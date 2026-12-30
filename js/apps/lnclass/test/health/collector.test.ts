import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest"
import { Collector, type CollectorOptions, type SampleRow } from "#server/infrastructure/health/collector.ts"
import { ErrorCounter } from "#server/infrastructure/health/error-counter.ts"
import { type ErrorSubscriber, errorReporter } from "#server/infrastructure/health/error-reporter.ts"

let now: Date
let batches: SampleRow[][]
const store = {
  upsert: async (rows: readonly SampleRow[]) => {
    batches.push([...rows])
    return rows.length
  },
}

beforeEach(() => {
  now = new Date("2026-12-09T10:25:00Z")
  batches = []
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
})

const collector = (options: CollectorOptions = {}) => new Collector({ store, clock: { now: () => now }, ...options })
const show = (key: string | null, ms = 10, failed = false) => ({ key, ms, failed })
const subscribe = (subscriber: ErrorSubscriber) => {
  errorReporter.subscribe(subscriber)
  onTestFinished(() => errorReporter.unsubscribe(subscriber))
}
const spyReports = () => {
  const report = vi.fn<ErrorSubscriber["report"]>()
  subscribe({ report })
  return () => report.mock.calls.map(([error, { handled, source }]) => ({ error, handled, source }))
}

test("les requêtes d'une heure et d'une clé s'additionnent : nombre, échecs, somme, maximum et histogramme", () => {
  const c = collector()
  c.recordRequest(show("catalog/courses#show", 80))
  c.recordRequest(show("catalog/courses#show", 1800, true))
  c.recordRequest(show("catalog/courses#show", 400))
  const rows = c.drain()
  expect(rows).toMatchObject([
    {
      hour: new Date("2026-12-09T10:00:00Z"),
      kind: "request",
      key: "catalog/courses#show",
      count: 3,
      failures: 1,
      durationMsSum: 2280,
      durationMsMax: 1800,
    },
  ])
  expect(rows[0]?.histogram.counts).toEqual([1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0])
})

test("une autre clé, une autre heure ou un autre type est une autre ligne", () => {
  const c = collector()
  c.recordRequest(show("a#show"))
  c.recordRequest(show("b#show"))
  c.recordJob(show("a#show"))
  now = new Date("2026-12-09T11:25:00Z")
  c.recordRequest(show("a#show"))
  expect(c.drain()).toHaveLength(4)
})

test("une tâche compte ses exécutions, ses échecs et sa durée", () => {
  const c = collector()
  c.recordJob(show("Analytics::RollupDailyCountsJob", 12_000, true))
  const [row] = c.drain()
  expect(row).toMatchObject({
    kind: "job",
    key: "Analytics::RollupDailyCountsJob",
    count: 1,
    failures: 1,
    durationMsSum: 12_000,
    durationMsMax: 12_000,
  })
  expect(row?.histogram.counts.at(-1)).toBe(1)
})

test("une erreur compte ses signalements et, en échecs, ceux qui n'étaient pas traités ; sans durée", () => {
  const c = collector()
  for (const unhandled of [false, true]) c.recordError({ key: "ActiveRecord::Deadlocked@application.action_dispatch", unhandled })
  const [row] = c.drain()
  expect(row).toMatchObject({ kind: "error", count: 2, failures: 1, durationMsSum: 0, durationMsMax: 0 })
  expect(row?.histogram.total).toBe(0)
})

test("le point de santé, Mission Control et Active Storage ne sont pas mesurés", () => {
  const c = collector()
  for (const key of [
    "rails/health#show",
    "mission_control/jobs/jobs#index",
    "mission_control/jobs/dashboard#index",
    "active_storage/blobs/redirect#show",
    "active_storage/disk#show",
    "rails/info#index",
  ])
    c.recordRequest(show(key, 5))
  expect(c.drain().map((row) => row.key)).toEqual(["rails/info#index"])
})

test("une clé qui pourrait être une adresse, ou vide, est écartée", () => {
  const c = collector()
  for (const key of ["catalog/courses#show?q=1", "q=1", "", null, "  "]) c.recordRequest(show(key, 5))
  expect(c.drain()).toEqual([])
})

test("une clé plus longue que la colonne est coupée à 120 caractères ; deux clés coupées pareil font une ligne", () => {
  const c = collector()
  for (const end of ["1", "2"]) c.recordError({ key: `${"A".repeat(130)}${end}`, unhandled: false })
  expect(c.drain()).toMatchObject([{ key: "A".repeat(120), count: 2 }])
})

test("éteint, il ne mesure rien", () => {
  const c = collector({ enabled: () => false })
  c.recordRequest(show("a#show"))
  c.recordJob(show("A"))
  c.recordError({ key: "E@x", unhandled: true })
  expect(c.drain()).toEqual([])
})

test("flush donne les lignes au magasin en un lot, et vide le cumul", async () => {
  const c = collector()
  c.recordRequest(show("a#show"))
  c.recordJob(show("J"))
  expect(await c.flush()).toBe(2)
  expect(batches.map((batch) => batch.length)).toEqual([2])
  expect(c.drain()).toEqual([])
  expect(await c.flush()).toBe(0)
  expect(batches).toHaveLength(1)
})

test("une écriture ratée est rattrapée et signalée ; le cumul de cette minute est perdu, le suivant s'écrit", async () => {
  const reports = spyReports()
  const failure = new Error("base absente")
  const upsert = vi.fn(store.upsert).mockRejectedValueOnce(failure)
  const c = collector({ store: { upsert } })
  c.recordRequest(show("a#show"))
  expect(await c.flush()).toBe(0)
  expect(reports()).toEqual([{ error: failure, handled: true, source: "health.flush" }])
  expect(c.drain()).toEqual([])
  c.recordRequest(show("b#show"))
  expect(await c.flush()).toBe(1)
})

const broken = {
  now: () => {
    throw new TypeError("horloge cassée")
  },
}

test("une mesure impossible n'atteint jamais la requête : elle est signalée, puis la suivante compte", () => {
  const reports = spyReports()
  let clock: { now: () => Date } = broken
  const c = collector({ clock: { now: () => clock.now() } })
  c.recordRequest(show("a#show"))
  expect(reports()).toEqual([{ error: expect.any(TypeError), handled: true, source: "health.record" }])
  clock = { now: () => now }
  c.recordRequest(show("a#show"))
  expect(c.drain()).toHaveLength(1)
})

test("un cumul qui échoue à chaque fois, abonné comme en production, répond sans boucler", () => {
  const reports = spyReports()
  const failing = collector({ clock: broken })
  subscribe(new ErrorCounter({ collector: failing }))
  failing.recordRequest(show("a#show"))
  failing.recordJob(show("J"))
  failing.recordError({ key: "E@x", unhandled: true })
  expect(reports()).toHaveLength(3)
})

test("sans intervalle, aucun minuteur ; arrêter un cumul jamais démarré ne fait rien", () => {
  const c = collector()
  c.recordRequest(show("a#show"))
  expect(c.isRunning).toBe(false)
  c.stop()
})

test("avec un intervalle, la première mesure démarre un seul minuteur, et la sortie écrit le reste", async () => {
  vi.useFakeTimers()
  const hooks: (() => Promise<void>)[] = []
  const c = collector({ interval: 60, exitHook: (block) => void hooks.push(block) })
  expect(c.isRunning).toBe(false)
  c.recordRequest(show("a#show"))
  c.recordRequest(show("a#show"))
  expect([c.isRunning, hooks.length, vi.getTimerCount()]).toEqual([true, 1, 1])

  await vi.advanceTimersByTimeAsync(59_000)
  expect(batches).toHaveLength(0)
  await vi.advanceTimersByTimeAsync(1000)
  expect(batches).toHaveLength(1)

  c.recordRequest(show("b#show"))
  await hooks[0]?.()
  expect(c.isRunning).toBe(false)
  expect(batches.at(-1)?.map((row) => row.key)).toEqual(["b#show"])
})

test("le cumul du processus est un seul objet, éteint tant que le serveur ne l'a pas configuré", () => {
  expect(Collector.instance).toBe(Collector.instance)
  Collector.instance.recordRequest(show("a#show"))
  expect(Collector.instance.drain()).toEqual([])

  const configured = Collector.configure({ store })
  expect(Collector.instance).toBe(configured)
  Collector.instance.recordRequest(show("a#show"))
  expect(Collector.instance.drain()).toHaveLength(1)
  Collector.configure({ enabled: () => false })
})
