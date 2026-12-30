import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import type { Db } from "../src/infrastructure/database.ts"
import { copyOf, listen, scratchDatabase, trialApp } from "./support.ts"

let db: Db
let drop: () => Promise<void>
beforeAll(async () => {
  ;({ db, drop } = await scratchDatabase())
})
afterAll(() => drop())
beforeEach(async () => {
  await db.deleteFrom("copies").execute()
  await db.deleteFrom("attempts").execute()
})

describe("sans TRIAL_TOOLS", () => {
  it.each([
    ["POST", "/trial/fault"],
    ["POST", "/trial/clear"],
    ["GET", "/trial/copies"],
  ])("%s %s n'existe pas", async (method, path) => {
    const reply = await trialApp(db).request(path, { method, headers: { Accept: "text/html" } })
    expect(reply.status).toBe(404)
  })
})

/** Un vrai serveur en http, un élève connecté et une copie prête : seul moyen de voir une connexion coupée. */
async function connected(random?: () => number) {
  const trial = trialApp(db, { insecure: true, tools: true, ...(random ? { random } : {}) })
  const { url, close } = await listen(trial.app)
  const signIn = await trial.app.request("http://localhost/api/v1/session", {
    method: "POST",
    headers: { Origin: "http://localhost" },
    body: JSON.stringify({ contact: "0700000001", pin: "2580" }),
  })
  const session = signIn.headers.get("set-cookie")?.split(";")[0] ?? ""
  const copy = copyOf(await trial.pack(session))
  const fault = (mode: string, more = {}) => fetch(`${url}/trial/fault`, { method: "POST", body: JSON.stringify({ mode, ...more }) })
  const send = () =>
    fetch(`${url}/api/v1/offline_copies`, {
      method: "POST",
      headers: { Origin: url, Cookie: session },
      body: JSON.stringify({ student_public_id: "eleve-1", copies: [copy] }),
    })
  const count = async () => ((await (await fetch(`${url}/trial/copies`)).json()) as { count: number }).count
  return { url, close, fault, send, count }
}

describe("avec TRIAL_TOOLS", () => {
  it("before : rien n'est écrit, l'envoi suivant passe", async () => {
    const { fault, send, count, close } = await connected()
    await fault("before")
    await expect(send()).rejects.toThrow()
    expect(await count()).toBe(0)
    await fault("none")
    expect(await (await send()).json()).toMatchObject({ results: [{ status: "synced", percent: 100 }] })
    await close()
  })

  it("after : la copie est écrite, la réponse perdue, et le second envoi rend already_synced", async () => {
    const { fault, send, count, close } = await connected()
    await fault("after", { times: 1 })
    await expect(send()).rejects.toThrow()
    expect(await count()).toBe(1)
    expect(await (await send()).json()).toMatchObject({ results: [{ status: "already_synced", percent: 100 }] })
    expect(await count()).toBe(1)
    await close()
  })

  it("random : coupe avant, après ou pas du tout ; clear efface et arrête les coupures", async () => {
    const draws = [0.1, 0.4, 0.9, 0.1]
    const { url, fault, send, count, close } = await connected(() => draws.shift() ?? 0.9)
    await fault("random", { rate: 0.5 })
    await expect(send()).rejects.toThrow()
    expect(await count()).toBe(0)
    await expect(send()).rejects.toThrow()
    expect(await count()).toBe(1)
    expect((await send()).status).toBe(200)
    await fetch(`${url}/trial/clear`, { method: "POST" })
    expect(await count()).toBe(0)
    expect((await send()).status).toBe(200)
    expect((await fault("nimporte")).status).toBe(422)
    await close()
  })
})
