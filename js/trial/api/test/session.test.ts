import { TRIAL_ACCOUNT } from "@lnclass/trial-contract"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import type { Db } from "../src/infrastructure/database.ts"
import { networkOf } from "../src/routes/context.ts"
import { SECOND_ACCOUNT } from "../src/seed/content.ts"
import { cookieOf, ORIGIN, scratchDatabase, type TrialApp, trialApp } from "./support.ts"

const MINUTE = 60_000
const DAY = 24 * 3600 * 1000
const WRONG = { contact: TRIAL_ACCOUNT.contact, pin: "0000" }

let db: Db
let drop: () => Promise<void>
let trial: TrialApp
beforeAll(async () => {
  ;({ db, drop } = await scratchDatabase())
})
afterAll(() => drop())
beforeEach(async () => {
  await db.deleteFrom("attempts").execute()
  await db.deleteFrom("sessions").execute()
  trial = trialApp(db)
})

const statusOfHome = async (session?: string) => (await trial.api("/home", {}, session)).status

describe("cookie de session", () => {
  it("est __Host-, Secure, HttpOnly, Lax, et le jeton n'est ni dans le corps ni en clair en base", async () => {
    const reply = await trial.post("/session", TRIAL_ACCOUNT)
    expect(await reply.json()).toEqual({ student: { public_id: "eleve-1", first_name: "Awa" } })
    const header = reply.headers.get("set-cookie") ?? ""
    expect(header).toMatch(/^__Host-trial=[\w-]{43}; Max-Age=\d+; Path=\/; HttpOnly; Secure; SameSite=Lax$/)
    expect(header).not.toMatch(/Domain/i)
    const [row] = await db.selectFrom("sessions").selectAll().execute()
    const token = cookieOf(reply).split("=")[1] ?? ""
    expect(row?.token_digest).toHaveLength(32)
    expect(row?.token_digest.equals(Buffer.from(token, "base64url"))).toBe(false)
    expect(JSON.stringify(trial.logs)).not.toContain(token)
    expect(JSON.stringify(trial.logs)).not.toMatch(/2580|0700000001/)
  })

  it("prend un nom simple, sans Secure, seulement pour les essais en http", async () => {
    const local = trialApp(db, { insecure: true })
    const reply = await local.app.request("http://localhost/api/v1/session", {
      method: "POST",
      headers: { Origin: "http://localhost" },
      body: JSON.stringify(TRIAL_ACCOUNT),
    })
    expect(reply.status).toBe(200)
    expect(reply.headers.get("set-cookie")).toMatch(/^trial=[\w-]{43}; Max-Age=\d+; Path=\/; HttpOnly; SameSite=Lax$/)
    expect(reply.headers.get("strict-transport-security")).toBeNull()
  })

  it("ne lit pas un cookie du nom simple en ligne", async () => {
    const session = await trial.signIn()
    expect(await statusOfHome(session)).toBe(200)
    expect(await statusOfHome(session.replace("__Host-trial", "trial"))).toBe(401)
  })

  it("refuse sans cookie, avec un cookie inventé ou un jeton Bearer", async () => {
    const session = await trial.signIn()
    expect(await statusOfHome()).toBe(401)
    expect(await statusOfHome(`__Host-trial=${"a".repeat(43)}`)).toBe(401)
    const bearer = await trial.api("/home", { headers: { Authorization: `Bearer ${session.split("=")[1]}` } })
    expect(bearer.status).toBe(401)
  })

  it("est révoqué en base à la déconnexion, pas seulement effacé du téléphone", async () => {
    const session = await trial.signIn()
    const other = await trial.signIn()
    const reply = await trial.write("DELETE", "/session", undefined, session)
    expect(reply.status).toBe(204)
    expect(reply.headers.get("set-cookie")).toMatch(/^__Host-trial=; Max-Age=0; Path=\/; HttpOnly; Secure; SameSite=Lax$/)
    expect(await statusOfHome(session)).toBe(401)
    expect(await statusOfHome(other)).toBe(200)
    expect((await trial.write("DELETE", "/session", undefined, session)).status).toBe(204)
  })

  it("ferme la session du précédent quand un autre élève se connecte sur le même téléphone", async () => {
    const first = await trial.signIn()
    const second = await trial.signIn(SECOND_ACCOUNT, first)
    expect(await statusOfHome(first)).toBe(401)
    expect(await (await trial.api("/home", {}, second)).json()).toMatchObject({ student: { public_id: "eleve-2" } })
  })

  it("expire après 30 jours sans visite, et chaque visite repousse l'échéance", async () => {
    const session = await trial.signIn()
    trial.advance(29 * DAY)
    expect(await statusOfHome(session)).toBe(200)
    trial.advance(29 * DAY)
    expect(await statusOfHome(session)).toBe(200)
    trial.advance(30 * DAY)
    expect(await statusOfHome(session)).toBe(401)
  })
})

describe("origine des écritures", () => {
  const accepted = [{ Origin: ORIGIN }, { "Sec-Fetch-Site": "same-origin" }, { Origin: ORIGIN, "Sec-Fetch-Site": "same-origin" }]
  const refused: Record<string, string>[] = [
    {},
    { Origin: "https://autre.test" },
    { Origin: "http://essai.test" },
    { Origin: "null" },
    { Origin: `${ORIGIN}.pirate.test` },
    { "Sec-Fetch-Site": "cross-site" },
    { "Sec-Fetch-Site": "same-site" },
    { "Sec-Fetch-Site": "none" },
    { Origin: ORIGIN, "Sec-Fetch-Site": "same-site" },
    { Origin: "https://autre.test", "Sec-Fetch-Site": "same-origin" },
  ]
  it.each(accepted)("accepte %o", async (headers) => {
    expect((await trial.post("/session", TRIAL_ACCOUNT, undefined, headers)).status).toBe(200)
  })

  it.each(refused)("refuse %o, partout, sans rien faire", async (headers) => {
    const session = await trial.signIn()
    for (const path of ["/session", "/offline_copies", "/reports"]) {
      const reply = await trial.post(path, TRIAL_ACCOUNT, session, headers)
      expect(reply.status, path).toBe(403)
      expect(await reply.json()).toEqual({ error: "cross_site" })
    }
    expect((await trial.write("DELETE", "/session", undefined, session, headers)).status).toBe(403)
    expect(await statusOfHome(session)).toBe(200)
  })

  it("n'ouvre rien à une autre adresse (pas de CORS)", async () => {
    const headers = { Origin: "https://autre.test", "Access-Control-Request-Method": "POST" }
    const reply = await trial.api("/session", { method: "OPTIONS", headers })
    expect([...reply.headers.keys()].filter((name) => name.startsWith("access-control"))).toEqual([])
  })
})

describe("essais de connexion", () => {
  const attempt = (body: unknown, ip = "192.0.2.1", app = trialApp(db, { trustProxy: true })) =>
    app.post("/session", body, undefined, { Origin: ORIGIN, "X-Forwarded-For": ip })

  it("répond pareil à un contact connu et à un inconnu, et prend le même temps", async () => {
    const timed = async (body: unknown) => {
      const start = performance.now()
      const reply = await trial.post("/session", body)
      return { status: reply.status, body: await reply.json(), ms: performance.now() - start }
    }
    await timed(WRONG)
    const known = await timed(WRONG)
    const unknown = await timed({ contact: "0799999999", pin: "0000" })
    expect(known).toMatchObject({ status: 401, body: { error: "invalid" } })
    expect(unknown).toMatchObject({ status: 401, body: { error: "invalid" } })
    expect(unknown.ms).toBeGreaterThan(known.ms / 3)
  })

  it("bloque un contact après 5 essais, quelle que soit l'écriture du numéro, et le libère après 15 minutes", async () => {
    for (const contact of ["0700000001", "07 00 00 00 01", "07-00-00-00-01", "0700000001", "0700000001"]) {
      expect((await trial.post("/session", { contact, pin: "0000" })).status).toBe(401)
    }
    const blocked = await trial.post("/session", TRIAL_ACCOUNT)
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get("retry-after")).toBe("900")
    expect((await trial.post("/session", SECOND_ACCOUNT)).status).toBe(200)
    trial.advance(15 * MINUTE)
    expect((await trial.post("/session", TRIAL_ACCOUNT)).status).toBe(200)
  })

  it("bloque aussi un contact inconnu : le blocage ne dit pas qu'il existe", async () => {
    const body = { contact: "0799999999", pin: "0000" }
    for (let n = 0; n < 5; n++) expect((await trial.post("/session", body)).status).toBe(401)
    expect((await trial.post("/session", body)).status).toBe(429)
  })

  it("compte 5 essais même envoyés tous ensemble", async () => {
    const replies = await Promise.all(Array.from({ length: 12 }, () => trial.post("/session", WRONG)))
    expect(replies.filter((reply) => reply.status === 401)).toHaveLength(5)
  })

  it("plafonne à 20 essais par jour et par contact ; une connexion réussie remet à zéro", async () => {
    const tries = async (count: number) => {
      const statuses: number[] = []
      for (let n = 0; n < count; n++) {
        statuses.push((await trial.post("/session", WRONG)).status)
        if (n % 5 === 4) trial.advance(15 * MINUTE)
      }
      return statuses.filter((status) => status === 401).length
    }
    expect(await tries(15)).toBe(15)
    await trial.signIn()
    expect(await tries(25)).toBe(20)
    trial.advance(DAY)
    expect((await trial.post("/session", TRIAL_ACCOUNT)).status).toBe(200)
  }, 30_000)

  it("bloque une adresse après 30 essais ratés, sur des contacts différents", async () => {
    for (let n = 0; n < 30; n++) {
      expect((await attempt({ contact: `07${String(n).padStart(8, "1")}`, pin: "0000" })).status).toBe(401)
    }
    expect((await attempt(TRIAL_ACCOUNT)).status).toBe(429)
    expect((await attempt(TRIAL_ACCOUNT, "192.0.2.2")).status).toBe(200)
  }, 30_000)

  it("ne croit que la dernière adresse de X-Forwarded-For, et seulement derrière notre proxy", async () => {
    const keys = async () => (await db.selectFrom("attempts").select("key").execute()).map((row) => row.key).sort()
    await attempt(WRONG, "203.0.113.9, 192.0.2.7")
    const proxied = await keys()
    await attempt(WRONG, "198.51.100.4, 192.0.2.7")
    expect(await keys()).toEqual(proxied)
    const direct = trialApp(db)
    await attempt(WRONG, "192.0.2.50", direct)
    const unproxied = await keys()
    await attempt(WRONG, "192.0.2.51", direct)
    expect(await keys()).toEqual(unproxied)
  })

  it.each([
    ["::ffff:192.0.2.1", "192.0.2.1"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
    ["2001:0db8:0001:0002::9", "2001:db8:1:2::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
  ])("compte %s comme %s", (ip, network) => expect(networkOf(ip)).toBe(network))

  it("refuse un corps illisible ou trop gros", async () => {
    for (const body of ["pas du json", "null", {}, { contact: "0700000001" }, { contact: 1, pin: 2 }]) {
      expect((await trial.post("/session", body)).status).toBe(422)
    }
    expect((await trial.post("/session", { ...TRIAL_ACCOUNT, more: "x".repeat(3000) })).status).toBe(413)
  })
})
