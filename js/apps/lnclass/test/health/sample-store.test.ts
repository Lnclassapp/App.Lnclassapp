import { db, transaction } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import pg from "pg"
import { afterAll, beforeAll, expect, test, vi } from "vitest"
import { Collector } from "#server/infrastructure/health/collector.ts"
import { HISTOGRAM_COLUMNS, SampleStore } from "#server/infrastructure/health/sample-store.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const HOUR = new Date("2026-12-09T10:00:00Z")
const store = new SampleStore()
const minutes = (count: number) => new Date(HOUR.getTime() + count * 60_000)
const collector = (at = minutes(25)) => new Collector({ store, clock: { now: () => at } })
const request = (key: string, ms: number, failed = false) => ({ key, ms, failed })
const samples = () => db().selectFrom("health_samples").orderBy("hour").orderBy("kind").orderBy("key").selectAll().execute()
const flushOne = (key: string, ms: number, at?: Date) => {
  const c = collector(at)
  c.recordRequest(request(key, ms))
  return c.flush()
}
const histogram = (row: Awaited<ReturnType<typeof samples>>[number] | undefined) => HISTOGRAM_COLUMNS.map((name) => row?.[name])

test(
  "une écriture fait une ligne par heure, type et clé, avec tous les chiffres",
  inRollback(async () => {
    const c = collector()
    c.recordRequest(request("catalog/courses#show", 80))
    c.recordRequest(request("catalog/courses#show", 1800, true))
    c.recordJob(request("Analytics::RollupDailyCountsJob", 12_000))
    c.recordError({ key: "ActiveRecord::Deadlocked@application", unhandled: true })
    expect(await c.flush()).toBe(3)

    const [error, job, shown] = await samples()
    expect(shown).toMatchObject({
      hour: HOUR,
      kind: "request",
      key: "catalog/courses#show",
      count: 2,
      failures: 1,
      duration_ms_sum: 1880,
      duration_ms_max: 1800,
    })
    expect(histogram(shown)).toEqual([1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0])
    expect(job).toMatchObject({ kind: "job", key: "Analytics::RollupDailyCountsJob", gt_10000: 1 })
    expect(error).toMatchObject({ kind: "error", key: "ActiveRecord::Deadlocked@application", count: 1, failures: 1 })
  }),
)

test(
  "deux processus qui écrivent la même heure s'additionnent, et le plus grand maximum reste",
  inRollback(async () => {
    const [web, worker] = [collector(), collector(minutes(40))]
    web.recordRequest(request("a#show", 90))
    web.recordRequest(request("a#show", 2500, true))
    worker.recordRequest(request("a#show", 120))
    worker.recordRequest(request("a#show", 700))
    worker.recordRequest(request("a#show", 40, true))
    await web.flush()
    await worker.flush()

    const rows = await samples()
    expect(rows).toMatchObject([{ count: 5, failures: 2, duration_ms_sum: 3450, duration_ms_max: 2500 }])
    expect(histogram(rows[0])).toEqual([2, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0])
  }),
)

test(
  "le maximum garde la plus grande valeur, quel que soit l'ordre des écritures",
  inRollback(async () => {
    const maxima: unknown[] = []
    for (const ms of [3000, 10, 5000]) {
      await flushOne("a#show", ms)
      maxima.push((await samples())[0]?.duration_ms_max)
    }
    expect(maxima).toEqual([3000, 3000, 5000])
  }),
)

test(
  "une autre heure est une autre ligne",
  inRollback(async () => {
    await flushOne("a#show", 10)
    await flushOne("a#show", 10, minutes(60))
    expect((await samples()).map((row) => row.count)).toEqual([1, 1])
  }),
)

test(
  "un lot est une seule instruction, et un lot vide aucune",
  inRollback(async () => {
    const c = collector()
    for (let n = 0; n < 5; n++) c.recordRequest(request(`route${n}#show`, 10))
    const rows = c.drain()
    const queries = vi.spyOn(pg.Client.prototype, "query")
    expect(await store.upsert(rows)).toBe(5)
    expect(queries).toHaveBeenCalledTimes(1)
    await store.upsert(rows)
    expect(queries).toHaveBeenCalledTimes(2)
    expect(await store.upsert([])).toBe(0)
    expect(queries).toHaveBeenCalledTimes(2)
    queries.mockRestore()
    expect((await samples()).map((row) => row.count)).toEqual([2, 2, 2, 2, 2])
  }),
)

test(
  "la purge supprime les heures de plus de 90 jours, garde les autres, et dit combien",
  inRollback(async () => {
    const now = minutes(30)
    for (const age of [91, 89])
      await create("health_samples", { hour: new Date(HOUR.getTime() - age * 86_400_000), kind: "request", key: `age${age}`, count: 1 })
    expect(await store.purge({ now })).toBe(1)
    expect((await samples()).map((row) => row.key)).toEqual(["age89"])
    expect(await store.purge({ now })).toBe(0)
  }),
)

test("une première mesure prise dans une transaction n'y enferme pas le minuteur", async () => {
  const c = new Collector({ store, clock: { now: () => HOUR }, interval: 0.02, exitHook: () => undefined })
  await transaction(async () => c.recordRequest(request("dedans#show", 10)))
  await vi.waitFor(async () => expect((await samples()).map((row) => row.key)).toEqual(["dedans#show"]), 5000)
  c.stop()
})
