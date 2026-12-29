import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { LatencyHistogram } from "@lnclass/domain/health/entities/latency-histogram"
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest"
import { type Cache, MemoryCache, nullCache } from "#server/infrastructure/analytics/queries/cache.ts"
import { Overview } from "#server/infrastructure/health/queries/overview.ts"
import { statementsOf } from "../../analytics/queries/support.ts"

let drop = async () => {}
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())
afterEach(() => {
  vi.useRealTimers()
})

const SINCE = new Date("2026-12-02T10:00:00Z")
const HOUR = new Date("2026-12-08T14:00:00Z")
const GET_KEY = "teams/cockpit/features#show"
const POST_KEY = "identity/sessions#create"
const ROLLUP = "Analytics::RollupDailyCountsJob"
const PUSH = "Communication::SendPushJob"

const check = (title: string, body: () => Promise<void>) => test(title, inRollback(body))
const plusHours = (at: Date, hours: number) => new Date(at.getTime() + hours * 3_600_000)
const read = (since = SINCE, cache: Cache = nullCache) => new Overview({ cache, served: new Set([GET_KEY]) }).call({ since })

type Sample = NonNullable<Parameters<typeof create<"health_samples">>[1]>
const requests = (key: string, histogram: Sample, given: Sample = {}) =>
  create("health_samples", {
    hour: HOUR,
    kind: "request",
    key,
    count: Object.values(histogram).reduce<number>((sum, value) => sum + Number(value), 0),
    ...histogram,
    ...given,
  })
const job = (key: string, hour: Date, failures: number) => create("health_samples", { kind: "job", key, hour, count: 1, failures })
const push = (status: string, sent_at: Date) => create("push_deliveries", { status, sent_at })
async function failedJob(class_name: string) {
  const { id } = await create("solid_queue_jobs", { queue_name: "default", class_name, arguments: "{}" })
  await create("solid_queue_failed_executions", { job_id: id, error: "boom" })
}

check("les écrans sont les clés servies en GET, leurs histogrammes additionnés sur la fenêtre", async () => {
  await requests(GET_KEY, { le_100: 30, le_1000: 5 })
  await requests(GET_KEY, { le_100: 20, gt_10000: 1 }, { hour: plusHours(HOUR, 1) })
  const { screens } = await read()
  expect(screens.map((screen) => screen.key)).toEqual([GET_KEY])
  expect(screens[0]?.histogram).toBeInstanceOf(LatencyHistogram)
  expect(screens[0]?.histogram.counts).toEqual([50, 0, 0, 0, 0, 5, 0, 0, 0, 0, 1])
})

check("une clé sans route GET n'est pas un écran, mais ses requêtes et ses erreurs comptent", async () => {
  await requests(GET_KEY, { le_100: 9 }, { failures: 1 })
  await requests(POST_KEY, { le_100: 18 }, { failures: 2 })
  await requests("gone/controller#index", { le_100: 3 })
  const facts = await read()
  expect(facts.screens.map((screen) => screen.key)).toEqual([GET_KEY])
  expect([facts.requests, facts.serverErrors]).toEqual([30, 3])
})

check("tâches et erreurs ne sont pas des requêtes", async () => {
  for (const [kind, key] of [
    ["job", ROLLUP],
    ["error", "ActiveRecord::Deadlocked@application"],
  ] as const)
    await create("health_samples", { hour: HOUR, kind, key, count: 100, failures: 4 })
  expect(await read()).toMatchObject({ requests: 0, serverErrors: 0, screens: [] })
})

check("l'heure d'avant la fenêtre n'est pas lue, la première heure l'est", async () => {
  await requests(GET_KEY, { le_100: 7 }, { hour: plusHours(SINCE, -1) })
  await requests(GET_KEY, { le_100: 2 }, { hour: SINCE })
  const facts = await read()
  expect([facts.requests, facts.screens.map((screen) => screen.histogram.total)]).toEqual([2, [2]])
})

check("la première mesure est la plus ancienne de toute la table ; null sans mesure", async () => {
  expect((await read()).firstSampleAt).toBeNull()
  await requests(GET_KEY, { le_100: 1 }, { hour: new Date("2026-10-01T03:00:00Z") })
  await job("Some::Job", new Date("2026-09-01T03:00:00Z"), 0)
  expect((await read()).firstSampleAt).toEqual(new Date("2026-09-01T03:00:00Z"))
})

check("les envois depuis le début de la fenêtre sont comptés par statut", async () => {
  await push("delivered", HOUR)
  await push("delivered", plusHours(HOUR, 1))
  await push("gone", SINCE)
  await push("failed", new Date(SINCE.getTime() - 1000))
  expect((await read()).push).toEqual({ delivered: 2, gone: 1 })
})

check("des exercices annoncés ensemble à un élève sont un seul envoi", async () => {
  const { id: user_id } = await create("users")
  for (const object_key of ["a", "b"])
    await create("push_deliveries", { user_id, motive: "assignment_new", object_key, status: "delivered", sent_at: HOUR })
  expect((await read()).push).toEqual({ delivered: 1 })
})

check("les tâches en échec sont comptées par classe, quel que soit leur âge", async () => {
  for (const name of [ROLLUP, PUSH, PUSH]) await failedJob(name)
  const { failedJobs } = await read()
  expect(failedJobs.toSorted((a, b) => b.count - a.count)).toEqual([
    { className: PUSH, count: 2 },
    { className: ROLLUP, count: 1 },
  ])
})

check("cumul nocturne : le dernier jour agrégé, et l'échec ou non de la dernière exécution", async () => {
  for (const day of ["2026-12-06", "2026-12-08"]) await create("analytics_daily_counts", { day, name: "active_day" })
  await job(ROLLUP, new Date("2026-12-07T01:00:00Z"), 1)
  await job(ROLLUP, new Date("2026-12-08T01:00:00Z"), 0)
  await job("Other::Job", new Date("2026-12-09T01:00:00Z"), 1)
  expect(await read()).toMatchObject({ nightlyDay: "2026-12-08", nightlyRunFailed: false })
})

check("une dernière exécution en échec est signalée ; sans exécution ni jour agrégé, null", async () => {
  expect(await read()).toMatchObject({ nightlyDay: null, nightlyRunFailed: null })
  await job(ROLLUP, new Date("2026-12-08T01:00:00Z"), 1)
  expect((await read()).nightlyRunFailed).toBe(true)
})

// Les six de Rails, et une pour savoir si la table des tâches de Node existe.
check("une lecture à froid tient en sept requêtes, la suivante dans les cinq minutes n'en fait aucune", async () => {
  await requests(GET_KEY, { le_100: 9 })
  const cache = new MemoryCache()
  expect((await statementsOf(() => read(SINCE, cache))).length).toBeLessThanOrEqual(7)
  expect(await statementsOf(() => read(SINCE, cache))).toEqual([])
})

check("le cache tient cinq minutes, et une autre heure de début est une autre entrée", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  const cache = new MemoryCache()
  await requests(GET_KEY, { le_100: 9 })
  await read(SINCE, cache)
  await requests(GET_KEY, { le_100: 1 }, { hour: plusHours(HOUR, 1) })
  expect((await read(SINCE, cache)).requests).toBe(9)
  expect((await read(plusHours(SINCE, -1), cache)).requests).toBe(10)
  vi.setSystemTime(Date.now() + 6 * 60_000)
  expect((await read(SINCE, cache)).requests).toBe(10)
})

check("rien de personnel : des clés de route, des noms de classe, des nombres et des dates", async () => {
  await requests(GET_KEY, { le_100: 9 })
  await push("delivered", HOUR)
  await failedJob(PUSH)
  const facts = await read()
  const names = ["failedJobs", "firstSampleAt", "nightlyDay", "nightlyRunFailed", "push", "requests", "screens", "serverErrors"]
  expect(Object.keys(facts).sort()).toEqual(names)
  expect(Object.keys(facts.failedJobs[0] ?? {}).sort()).toEqual(["className", "count"])
})
