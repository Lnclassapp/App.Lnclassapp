import { db, sql } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { ReadCockpitPolicy } from "@lnclass/domain/analytics/policies/read-cockpit-policy"
import { failure } from "@lnclass/domain/shared/result"
import pg from "pg"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { HealthOverviewModel } from "#contracts/teams/health/overviews.ts"
import overviews from "#server/api/teams/health/overviews.routes.ts"
import { Overview } from "#server/infrastructure/health/queries/overview.ts"
import { statementsOf } from "../../../../analytics/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../../support/index.ts"
import { read } from "../cockpit/support.ts"

withDatabase()
testApp(overviews)

const PATH = "/api/teams/dashboard/health"
const HOUR = new Date("2026-12-08T14:00:00Z")
/** Les chiffres sont gardés 5 minutes par le processus : chaque test avance l'horloge d'une heure pour lire les siens. */
let now = new Date("2026-12-09T00:30:00Z")
beforeEach(() => {
  now = new Date(now.getTime() + 3_600_000)
  vi.useFakeTimers({ toFake: ["Date"], now })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

type Shown = Extract<HealthOverviewModel, { failed: false }>
type Sample = NonNullable<Parameters<typeof create<"health_samples">>[1]>
const check = (title: string, body: () => Promise<void>) => it(title, inRollback(body))
const open = () => read<Shown>(PATH)
const sample = (key: string, histogram: Sample, given: Sample = {}) =>
  create("health_samples", {
    hour: HOUR,
    kind: "request",
    key,
    count: Object.values(histogram).reduce<number>((sum, value) => sum + Number(value), 0),
    ...histogram,
    ...given,
  })
const rollup = (given: Sample = {}) =>
  sample("Analytics::RollupDailyCountsJob", { le_10000: 1 }, { kind: "job", hour: new Date("2026-12-09T01:00:00Z"), ...given })

/** Trois écrans classés (deux sous 1,5 s), un à 49 requêtes, des erreurs, un cumul nocturne à jour. */
async function measures() {
  await sample("catalog/courses#show", { le_100: 90, le_300: 8, le_2000: 2 })
  await sample("teams/cockpit/features#show", { le_500: 60, le_1000: 40 })
  await sample("classroom/student_homes#show", { le_1000: 30, le_2000: 70 })
  await sample("catalog/revision_sheets#index", { le_100: 49 })
  await sample("identity/sessions#create", { le_100: 2000 }, { failures: 2 })
  await rollup()
  await create("analytics_daily_counts", { day: "2026-12-08", name: "active_day" })
}

check("l'équipe seule : 404 pour les autres comptes, la connexion pour un visiteur", () =>
  expectRights(`GET ${PATH}`, { visitor: 401, student: 404, teacher: 404, school_admin: 404, team: 200 }),
)

check("les écrans servis en GET d'au moins 50 requêtes, le plus lent d'abord, et le taux d'erreur de toutes les requêtes", async () => {
  await measures()
  const model = await open()
  expect(model).toMatchObject({
    isMeasured: true,
    withinBudgetCount: 2,
    countedScreens: 3,
    serverErrors: 2,
    nightlyStatus: "ok",
    toTreat: [],
  })
  expect(model.withinBudgetPercent).toBeCloseTo(66.7, 1)
  expect(model.serverErrorPercent).toBeCloseTo((2 / 2349) * 100, 5)
  expect(model.slowest.map(({ key, requests, isWithinBudget }) => [key, requests, isWithinBudget])).toEqual([
    ["classroom/student_homes#show", 100, false],
    ["teams/cockpit/features#show", 100, true],
    ["catalog/courses#show", 100, true],
  ])
  expect(model.slowest[0]).toMatchObject({ shareUnderBudget: 0.3 })
})

check("les tâches en échec : celles de Rails et celles de Node, par classe", async () => {
  const failed = async (class_name: string) => {
    const { id } = await create("solid_queue_jobs", { queue_name: "default", class_name, arguments: "{}" })
    await create("solid_queue_failed_executions", { job_id: id, error: "boom" })
  }
  await failed("Communication::SendPushJob")
  await sql`CREATE SCHEMA lnclass_js_jobs`.execute(db())
  await sql`CREATE TABLE lnclass_js_jobs.job (name text, state text)`.execute(db())
  await sql`INSERT INTO lnclass_js_jobs.job VALUES
    ('communication/send_push', 'failed'), ('crm/briefing', 'failed'), ('crm/briefing', 'failed'), ('crm/briefing', 'completed')`.execute(
    db(),
  )
  const { failedJobsTotal, toTreat } = await open()
  expect(failedJobsTotal).toBe(4)
  expect(toTreat).toHaveLength(2)
  expect(toTreat).toEqual(
    expect.arrayContaining([
      { kind: "failed_jobs", className: "Communication::SendPushJob", count: 2 },
      { kind: "failed_jobs", className: "Crm::BriefingJob", count: 2 },
    ]),
  )
})

check("les envois : délivrés sur délivrés, relancés, échoués et partis ; un envoi désactivé ne compte pas", async () => {
  for (const [status, count] of [
    ["delivered", 8],
    ["failed", 1],
    ["gone", 1],
    ["disabled", 5],
  ] as const)
    for (let n = 0; n < count; n++) await create("push_deliveries", { status, sent_at: HOUR })
  expect(await open()).toMatchObject({ pushDeliveredPercent: 80, pushFailed: 2, pushAttempted: 10 })
})

check("le cumul nocturne : en retard, en échec", async () => {
  await create("analytics_daily_counts", { day: "2026-12-06", name: "active_day" })
  expect(await open()).toMatchObject({ nightlyStatus: "late", nightlyLateDays: 2, toTreat: [{ kind: "nightly_late", days: 2 }] })
})

check("un cumul à jour dont la dernière exécution a échoué le dit", async () => {
  await rollup({ failures: 1 })
  await create("analytics_daily_counts", { day: "2026-12-08", name: "active_day" })
  expect(await open()).toMatchObject({ nightlyStatus: "failed", toTreat: [{ kind: "nightly_failed" }] })
})

check("aucun écran de 50 requêtes : pas de part, mais un taux d'erreur mesuré", async () => {
  await sample("catalog/courses#show", { le_100: 49 })
  expect(await open()).toMatchObject({ isMeasured: true, withinBudgetPercent: null, serverErrorPercent: 0, slowest: [] })
})

check("sans mesure, null et jamais 0 %", async () => {
  expect(await open()).toEqual({
    askedWeek: null,
    failed: false,
    firstSampleAt: null,
    isMeasured: false,
    withinBudgetPercent: null,
    withinBudgetCount: 0,
    countedScreens: 0,
    serverErrorPercent: null,
    serverErrors: 0,
    failedJobsTotal: 0,
    pushDeliveredPercent: null,
    pushFailed: 0,
    pushAttempted: 0,
    nightlyStatus: "unknown",
    nightlyLateDays: null,
    slowest: [],
    toTreat: [],
  })
})

check("une mesure hors de la fenêtre dit depuis quand la mesure est en place", async () => {
  await sample("catalog/courses#show", { le_100: 5 }, { hour: new Date("2026-11-20T08:00:00Z") })
  expect(await open()).toMatchObject({ isMeasured: false, firstSampleAt: "2026-11-20T08:00:00.000Z" })
})

check("une lecture en échec répond 500 et garde la semaine des onglets", async () => {
  vi.spyOn(Overview.prototype, "call").mockRejectedValue(new pg.DatabaseError("boom", 4, "error"))
  expect(await read(`${PATH}?week=2026-11-30`, 500)).toEqual({ askedWeek: "2026-11-30", failed: true })
})

check("un refus de la policy est une page introuvable, sans rien lire", async () => {
  const call = vi.spyOn(Overview.prototype, "call")
  vi.spyOn(ReadCockpitPolicy.prototype, "call").mockReturnValue(failure("forbidden"))
  await read(PATH, 404)
  expect(call).not.toHaveBeenCalled()
})

check("12 requêtes au plus ; une seconde visite dans les 5 minutes ne relit aucune mesure", async () => {
  await measures()
  const member = await signInAs("team")
  const statements = await statementsOf(() => member.get(PATH))
  expect(statements.length, statements.join("\n")).toBeLessThanOrEqual(12)
  expect(statements.some((one) => one.includes("health_samples"))).toBe(true)
  expect((await statementsOf(() => member.get(PATH))).filter((one) => one.includes("health_samples"))).toEqual([])
})
