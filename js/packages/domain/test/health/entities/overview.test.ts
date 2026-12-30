import { describe, expect, it } from "vitest"
import { LatencyHistogram } from "../../../src/health/entities/latency-histogram.ts"
import { Overview } from "../../../src/health/entities/overview.ts"
import type { OverviewFacts, ScreenMeasure } from "../../../src/health/ports/overview-read-port.ts"

const NOW = new Date("2026-12-09T10:30:00Z")
const SINCE = new Date("2026-12-02T10:00:00Z")
const STARTED = new Date("2026-12-04T08:00:00Z")

/** `fast` requêtes à 50 ms, `slow` à 2 000 ms. */
const screen = (key: string, { fast = 0, slow = 0 }: { fast?: number; slow?: number }): ScreenMeasure => {
  const histogram = new LatencyHistogram()
  for (let i = 0; i < fast; i++) histogram.add(50)
  for (let i = 0; i < slow; i++) histogram.add(2000)
  return { key, histogram }
}

const overview = (facts: Partial<OverviewFacts & { now: Date }> = {}) =>
  new Overview({
    now: NOW,
    since: SINCE,
    firstSampleAt: STARTED,
    screens: [],
    requests: 0,
    serverErrors: 0,
    failedJobs: [],
    push: {},
    nightlyDay: null,
    nightlyRunFailed: null,
    ...facts,
  })
const keys = (read: Overview) => read.countedScreens.map((counted) => counted.key)

describe("Overview", () => {
  it("les seuils : 1,5 s au 95e percentile, 50 requêtes, cinq écrans les plus lents", () => {
    expect([Overview.SCREEN_BUDGET_MS, Overview.PERCENTILE, Overview.MIN_SCREEN_REQUESTS, Overview.SLOWEST_SHOWN]).toEqual([
      1500, 0.95, 50, 5,
    ])
    expect(LatencyHistogram.BOUNDS_MS).toContain(Overview.SCREEN_BUDGET_MS)
  })

  it("un écran à 49 requêtes n'est pas compté, un à 50 l'est", () => {
    const read = overview({ screens: [screen("a#show", { fast: 49 }), screen("b#show", { fast: 50 })] })
    expect(read.countedScreens.map(({ key, requests }) => [key, requests])).toEqual([["b#show", 50]])
  })

  it("un écran tient dans le budget à partir de 95 % de requêtes sous 1,5 s, exactement", () => {
    const [over, limit] = overview({
      screens: [screen("limit", { fast: 95, slow: 5 }), screen("over", { fast: 94, slow: 6 })],
    }).countedScreens
    expect([limit?.key, limit?.isWithinBudget, limit?.shareUnderBudget]).toEqual(["limit", true, 0.95])
    expect([over?.key, over?.isWithinBudget, over?.shareUnderBudget]).toEqual(["over", false, 0.94])
    expect(limit?.p95).toBeLessThanOrEqual(1500)
    expect(over?.p95).toBeGreaterThan(1500)
  })

  it("p95 interpolé ; tri du plus lent au plus rapide, puis du plus visité, puis par clé", () => {
    const read = overview({
      screens: [
        screen("fast", { fast: 100 }),
        screen("slow_b", { slow: 60 }),
        screen("slow_a", { slow: 60 }),
        screen("slow_c", { slow: 80 }),
      ],
    })
    expect(keys(read)).toEqual(["slow_c", "slow_a", "slow_b", "fast"])
    expect(read.countedScreens[3]?.p95).toBeCloseTo(95)
    expect(read.countedScreens[1]?.p95).toBeCloseTo(1975)
  })

  it("les écrans les plus lents sont les cinq premiers de la liste", () => {
    const read = overview({ screens: Array.from({ length: 7 }, (_, i) => screen(`s${i}`, { fast: 60 + i })) })
    expect(read.slowest).toHaveLength(5)
    expect(read.slowest).toEqual(read.countedScreens.slice(0, 5))
  })

  it("la part des écrans dans le budget se lit parmi les écrans comptés", () => {
    const read = overview({
      screens: [screen("a", { fast: 100 }), screen("b", { fast: 100 }), screen("c", { slow: 100 }), screen("d", { fast: 10 })],
    })
    expect([read.withinBudgetCount, read.countedScreens.length]).toEqual([2, 3])
    expect(read.withinBudgetPercent).toBeCloseTo(66.667, 3)
  })

  it("sans écran compté il n'y a pas de part, ni 0 ni 100 %", () => {
    const read = overview({ screens: [screen("a", { fast: 10 })] })
    expect([read.withinBudgetPercent, read.countedScreens, read.slowest]).toEqual([null, [], []])
  })

  it.each([
    [1000, 3, 0.3],
    [0, 0, null],
    [10, 0, 0],
  ])("taux d'erreur serveur : %d requêtes, %d erreurs", (requests, serverErrors, expected) => {
    expect(overview({ requests, serverErrors }).serverErrorPercent).toBe(expected)
  })

  it("les tâches en échec sont rangées par classe, la plus nombreuse d'abord, et additionnées", () => {
    const failedJobs = [
      { className: "C", count: 1 },
      { className: "A", count: 3 },
      { className: "B", count: 1 },
    ]
    const read = overview({ failedJobs })
    expect(read.failedJobs.map(({ className }) => className)).toEqual(["A", "B", "C"])
    expect([read.failedJobsTotal, overview().failedJobsTotal]).toEqual([5, 0])
  })

  it("envois : livrés sur livrés, retentés, échoués et disparus ; désactivés et non configurés ne comptent pas", () => {
    const read = overview({ push: { delivered: 96, retry: 1, failed: 2, gone: 1, disabled: 50, not_configured: 7 } })
    expect([read.pushDeliveredPercent, read.pushAttempted, read.pushFailed]).toEqual([96, 100, 4])
  })

  it("sans envoi tenté il n'y a pas de taux", () => {
    const read = overview({ push: { disabled: 4 } })
    expect([read.pushDeliveredPercent, read.pushAttempted, read.pushFailed]).toEqual([null, 0, 0])
    expect(overview().pushDeliveredPercent).toBeNull()
  })

  it.each<[string, Partial<OverviewFacts & { now: Date }>, string, number | null]>([
    ["hier agrégé, dernière exécution réussie", { nightlyDay: "2026-12-08", nightlyRunFailed: false }, "ok", 0],
    ["hier agrégé, aucune exécution mesurée", { nightlyDay: "2026-12-08" }, "ok", 0],
    ["deux jours de retard", { nightlyDay: "2026-12-06", nightlyRunFailed: false }, "late", 2],
    ["à jour mais dernière exécution en échec", { nightlyDay: "2026-12-08", nightlyRunFailed: true }, "failed", 0],
    ["en retard, même si la dernière exécution a échoué", { nightlyDay: "2026-12-07", nightlyRunFailed: true }, "late", 1],
    ["aucun jour agrégé : inconnu, pas en retard", {}, "unknown", null],
    ["avant 2 h, l'avant-veille suffit", { now: new Date("2026-12-09T01:30:00Z"), nightlyDay: "2026-12-07" }, "ok", 0],
    ["dès 2 h, la veille est attendue", { now: new Date("2026-12-09T02:00:00Z"), nightlyDay: "2026-12-07" }, "late", 1],
  ])("cumul nocturne : %s", (_title, facts, status, lateDays) => {
    const read = overview(facts)
    expect([read.nightlyStatus, read.nightlyLateDays]).toEqual([status, lateDays])
  })

  it("à traiter : les tâches en échec par classe, puis le cumul en retard ou en échec", () => {
    const failedJobs = [{ className: "A", count: 2 }]
    expect(overview({ failedJobs, nightlyDay: "2026-12-06", nightlyRunFailed: false }).toTreat).toEqual([
      { kind: "failed_jobs", className: "A", count: 2 },
      { kind: "nightly_late", days: 2 },
    ])
    expect(overview({ nightlyDay: "2026-12-08", nightlyRunFailed: true }).toTreat).toEqual([{ kind: "nightly_failed" }])
    expect(overview({ nightlyDay: "2026-12-08", nightlyRunFailed: false }).toTreat).toEqual([])
    expect(overview().toTreat).toEqual([])
  })

  it("une lecture est mesurée dès une requête ; elle garde le début de la fenêtre et celui de la mesure", () => {
    expect([overview({ requests: 1 }).isMeasured, overview().isMeasured]).toEqual([true, false])
    expect([overview().since, overview().firstSampleAt]).toEqual([SINCE, STARTED])
  })
})
