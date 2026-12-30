import { db, sql } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { Router } from "#server/http/env.ts"
import { open, signedIn } from "#server/http/guards.ts"
import {
  claimPinAttempt,
  HOUR_MS,
  MINUTE_MS,
  numberEntryLimits,
  perAccount,
  perAccountOrIp,
  rateLimit,
  releasePinAttempt,
} from "#server/http/rate-limit.ts"
import { formRateLimited } from "#server/http/responses.ts"
import { databaseCache, expireCache, incrementCounter, nullCache } from "#server/infrastructure/shared/cache.ts"
import { signInAs, testApp, visitor, withDatabase } from "../support/index.ts"

withDatabase()
const START = Date.UTC(2026, 10, 2, 8)
const at = (ms: number): void => void vi.useFakeTimers({ toFake: ["Date"], now: START + ms })
afterEach(() => void vi.useRealTimers())
const rows = () => db().selectFrom("solid_cache_entries").selectAll().orderBy("id").execute()

describe("cache", () => {
  it(
    "fetch ne calcule qu'une fois, null compris, jusqu'à l'échéance",
    inRollback(async () => {
      at(0)
      let computed = 0
      const read = (value: unknown) =>
        databaseCache.fetch(["health", 1, null], { expiresInMs: 1000 }, async () => {
          computed++
          return value
        })
      expect([await read(null), await read("autre"), computed]).toEqual([null, null, 1])
      at(1000)
      expect([await read({ a: "é|1" }), await read("autre"), computed]).toEqual([{ a: "é|1" }, { a: "é|1" }, 2])
    }),
  )

  it(
    "lire, écrire, remplacer, effacer ; deux clés voisines ne se mélangent pas",
    inRollback(async () => {
      expect(await databaseCache.read("a")).toBeNull()
      await databaseCache.write("a", [1])
      await databaseCache.write("a", [2])
      await databaseCache.write(["a", "b"], "c")
      expect([await databaseCache.read("a"), await databaseCache.read("a/b")]).toEqual([[2], "c"])
      await databaseCache.delete("a")
      expect([await databaseCache.read("a"), await databaseCache.read("a/b")]).toEqual([null, "c"])
    }),
  )

  it(
    "ses lignes portent leur préfixe : Rails ne les lit pas",
    inRollback(async () => {
      await databaseCache.write("a", 1)
      const [row] = await rows()
      expect(row?.key.toString()).toBe("lnclass-js:a")
      expect(row?.byte_size).toBe("lnclass-js:a".length + "|1".length + 140)
    }),
  )

  it(
    "l'effacement prend les lignes de plus de deux semaines, cent au plus",
    inRollback(async () => {
      await sql`INSERT INTO solid_cache_entries (key, value, key_hash, byte_size, created_at)
      SELECT convert_to('old' || n, 'UTF8'), '\\x', n, 1, now() - interval '15 days' FROM generate_series(1, 120) n`.execute(db())
      await databaseCache.write("neuf", 1)
      await expireCache()
      const left = await rows()
      expect(left.length).toBeLessThanOrEqual(21)
      expect(left.at(-1)?.key.toString()).toBe("lnclass-js:neuf")
    }),
  )

  it("le cache vide calcule toujours", async () => {
    expect(await nullCache.fetch("a", {}, async () => 1)).toBe(1)
    expect(await nullCache.read("a")).toBeNull()
  })
})

describe("compteur", () => {
  it(
    "la fenêtre part de la première écriture et ne se prolonge pas",
    inRollback(async () => {
      const hit = () => incrementCounter("n", 1, { expiresInMs: 1000 })
      at(0)
      expect(await hit()).toBe(1)
      at(900)
      expect(await hit()).toBe(2)
      at(1000)
      expect(await hit()).toBe(1)
    }),
  )

  // Hors transaction : vingt connexions réelles en même temps.
  it("vingt ajouts simultanés comptent vingt", async () => {
    const counts = await Promise.all(Array.from({ length: 20 }, () => incrementCounter("race", 1, { expiresInMs: 60_000 })))
    expect(counts.sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, index) => index + 1))
    await db().deleteFrom("solid_cache_entries").execute()
  })
})

const probe = (router: Router): void => {
  router.post("/api/probe/ip", open(), rateLimit({ to: 2, withinMs: MINUTE_MS, scope: "probe" }), (c) => c.json({}))
  router.post("/api/probe/form", open(), rateLimit({ to: 1, withinMs: MINUTE_MS, scope: "form", refuse: formRateLimited }), (c) =>
    c.json({}),
  )
  router.post("/api/probe/account", signedIn(), rateLimit({ to: 1, withinMs: HOUR_MS, scope: "account", by: perAccount }), (c) =>
    c.json({}),
  )
  router.post("/api/probe/either", open(), rateLimit({ to: 1, withinMs: HOUR_MS, scope: "either", by: perAccountOrIp }), (c) => c.json({}))
  router.post(
    "/api/probe/when",
    open(),
    rateLimit({ to: 1, withinMs: HOUR_MS, scope: "when", when: (c) => c.req.query("count") === "1" }),
    (c) => c.json({}),
  )
  router.post("/api/probe/number", open(), ...numberEntryLimits(formRateLimited), (c) => c.json({}))
  router.post("/api/probe/pin", open(), async (c) => {
    if (!(await claimPinAttempt(c))) return formRateLimited(c)
    if (c.req.query("right")) await releasePinAttempt(c)
    return c.json({})
  })
}
const from = (ip: string) => ({ headers: { "X-Forwarded-For": ip } })

describe("plafonds", () => {
  it(
    "par adresse, sur une fenêtre fixe ; une autre adresse n'en souffre pas",
    inRollback(async () => {
      await testApp(probe)
      at(0)
      const hit = async (ip: string) => (await visitor().post("/api/probe/ip", {}, from(ip))).status
      expect([await hit("41.0.0.1"), await hit("41.0.0.1"), await hit("41.0.0.1"), await hit("41.0.0.2")]).toEqual([200, 200, 429, 200])
      at(MINUTE_MS)
      expect(await hit("41.0.0.1")).toBe(200)
    }),
  )

  it(
    "le refus d'un formulaire porte son texte",
    inRollback(async () => {
      await testApp(probe)
      await visitor().post("/api/probe/form")
      expect(await visitor().post("/api/probe/form")).toMatchObject({
        status: 429,
        json: { errors: { base: [expect.stringMatching(/\S/)] } },
      })
    }),
  )

  it(
    "par compte, sinon par adresse",
    inRollback(async () => {
      await testApp(probe)
      const [first, second] = [await signInAs("student"), await signInAs("student")]
      for (const path of ["account", "either"]) {
        const hit = async (client: { post: typeof first.post }) => (await client.post(`/api/probe/${path}`)).status
        expect([await hit(first), await hit(first), await hit(second)], path).toEqual([200, 429, 200])
      }
      expect([(await visitor().post("/api/probe/either")).status, (await visitor().post("/api/probe/either")).status]).toEqual([200, 429])
    }),
  )

  it(
    "when faux : ni compté, ni refusé",
    inRollback(async () => {
      await testApp(probe)
      const hit = async (count: number) => (await visitor().post(`/api/probe/when?count=${count}`)).status
      expect([await hit(0), await hit(0), await hit(1), await hit(0), await hit(1)]).toEqual([200, 200, 200, 200, 429])
    }),
  )

  it(
    "cinq codes faux par minute ; un code juste rend sa place, un refus n'en prend pas",
    inRollback(async () => {
      await testApp(probe)
      at(0)
      const hit = async (query = "") => (await visitor().post(`/api/probe/pin${query}`)).status
      for (let index = 0; index < 8; index++) expect(await hit("?right=1")).toBe(200)
      for (let index = 0; index < 5; index++) expect(await hit()).toBe(200)
      expect([await hit(), await hit(), await hit("?right=1")]).toEqual([429, 429, 429])
      at(MINUTE_MS)
      expect(await hit()).toBe(200)
    }),
  )

  it(
    "les numéros : 120 par minute et par adresse",
    inRollback(async () => {
      await testApp(probe)
      at(0)
      const statuses: number[] = []
      for (let index = 0; index < 121; index++) statuses.push((await visitor().post("/api/probe/number")).status)
      expect([statuses.filter((status) => status === 200).length, statuses.at(-1)]).toEqual([120, 429])
    }),
  )
})
