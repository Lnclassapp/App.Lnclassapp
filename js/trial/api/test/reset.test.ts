import { randomUUID } from "node:crypto"
import { TRIAL_ACCOUNT } from "@lnclass/trial-contract"
import { sql } from "kysely"
import { afterAll, describe, expect, it } from "vitest"
import { readConfig } from "../src/config.ts"
import { usesPublicPin } from "../src/infrastructure/accounts.ts"
import { connect } from "../src/infrastructure/database.ts"
import { accountsFrom } from "../src/seed/accounts.ts"
import { resetDatabase } from "../src/seed/reset-database.ts"
import { copyOf, dropDatabase, PUBLIC_SEED, SECRET, scratchDatabase, scratchUrl, trialApp } from "./support.ts"

const PINS = { TRIAL_PINS: "0711111111:8365, 0722222222:9174" }
const PUBLIC_PINS = PUBLIC_SEED.accounts.map((account) => account.pin)

describe("comptes de l'essai", () => {
  it("prend les comptes du dépôt en local, ceux de TRIAL_PINS en ligne", () => {
    expect(accountsFrom({})).toEqual(PUBLIC_SEED)
    expect(accountsFrom(PINS)).toMatchObject({
      chosen: true,
      accounts: [
        { public_id: "eleve-1", contact: "0711111111", pin: "8365" },
        { public_id: "eleve-2", contact: "0722222222", pin: "9174" },
      ],
    })
  })

  it("refuse la production sans TRIAL_PINS", () => {
    expect(() => accountsFrom({ NODE_ENV: "production" })).toThrow("TRIAL_PINS")
    expect(() => accountsFrom({ NODE_ENV: "production", TRIAL_PINS: "" })).toThrow("TRIAL_PINS")
  })

  it.each([
    "0711111111:8365",
    "0711111111:8365,0722222222:123",
    "0711111111:8365,0722222222:2580",
    "0711111111:8365,0711111111:9174",
    "0711111111:8365,0700000002:9174",
    "0711111111:8365;0722222222:9174",
  ])("refuse %s sans recopier un code", (value) => {
    const attempt = () => accountsFrom({ TRIAL_PINS: value })
    expect(attempt).toThrow("TRIAL_PINS")
    expect(attempt).not.toThrow(/8365|9174|2580/)
  })
})

describe("réglages", () => {
  const read = (env: Record<string, string>) => readConfig({ TRIAL_SECRET: SECRET, ...env })

  it("écoute sur PORT, sinon TRIAL_API_PORT, sinon 4100", () => {
    expect(read({ PORT: "8080", TRIAL_API_PORT: "4200" }).port).toBe(8080)
    expect(read({ TRIAL_API_PORT: "4200" }).port).toBe(4200)
    expect(read({}).port).toBe(4100)
  })

  it("est sûr par défaut", () => {
    expect(read({}).options).toMatchObject({ insecure: false, tools: false, trustProxy: false })
  })

  it.each(["TRIAL_TOOLS", "TRIAL_INSECURE"])("refuse %s=1 en production", (name) => {
    expect(read({ [name]: "1" })).toBeTruthy()
    expect(() => read({ [name]: "1", NODE_ENV: "production" })).toThrow(name)
  })

  it("refuse un secret absent ou court sans le recopier", () => {
    expect(() => readConfig({})).toThrow("TRIAL_SECRET")
    expect(() => readConfig({ TRIAL_SECRET: "trop-court" })).toThrow(/^(?!.*trop-court).*TRIAL_SECRET/)
  })
})

describe("reset", () => {
  const urls: string[] = []
  const newUrl = () => {
    const url = scratchUrl()
    urls.push(url)
    return url
  }
  afterAll(async () => {
    for (const url of urls) await dropDatabase(url)
  })

  it.each(["lnclass", "postgres", "lnclass_production", "x_api_1", "lnclass_trial-prod"])("refuse la base %s", async (name) => {
    for (const ifEmpty of [false, true]) {
      await expect(resetDatabase(`postgresql://nobody@127.0.0.1:1/${name}`, PUBLIC_SEED, { ifEmpty })).rejects.toThrow("Refusé")
    }
  })

  it("--if-empty remplit une seule fois, même lancé deux fois en même temps", async () => {
    const url = newUrl()
    // La base existe mais sans table, comme celle que crée le conteneur PostgreSQL.
    await resetDatabase(url, PUBLIC_SEED)
    const db = connect(url, () => {})
    await sql`DROP TABLE reports, copies, lessons, exercises, attempts, sessions, students`.execute(db)
    await db.destroy()
    const states = await Promise.all([1, 2].map(() => resetDatabase(url, PUBLIC_SEED, { ifEmpty: true })))
    expect(states.map((result) => result.state).sort()).toEqual(["created", "kept"])
  }, 20_000)

  it("--if-empty garde les copies, change les codes, et un reset simple efface tout", async () => {
    const { db, url, drop } = await scratchDatabase()
    try {
      const trial = trialApp(db)
      const session = await trial.signIn()
      await trial.send(session, [copyOf(await trial.pack(session), { client_copy_id: randomUUID() })])
      const count = async () => (await db.selectFrom("copies").select("percent").execute()).length

      expect(await usesPublicPin(db, PUBLIC_PINS)).toBe(true)
      expect((await resetDatabase(url, accountsFrom(PINS), { ifEmpty: true })).state).toBe("kept")
      expect(await usesPublicPin(db, PUBLIC_PINS)).toBe(false)
      expect(await count()).toBe(1)
      expect((await trial.post("/session", TRIAL_ACCOUNT)).status).toBe(401)
      expect((await trial.post("/session", { contact: "0711111111", pin: "8365" })).status).toBe(200)

      expect((await resetDatabase(url, PUBLIC_SEED)).state).toBe("created")
      expect(await count()).toBe(0)
    } finally {
      await drop()
    }
  }, 20_000)
})
