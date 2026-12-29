import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { ReadCockpitPolicy } from "@lnclass/domain/analytics/policies/read-cockpit-policy"
import { BuildActivity } from "@lnclass/domain/analytics/use-cases/build-activity"
import { addDays, type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"
import { failure } from "@lnclass/domain/shared/result"
import pg from "pg"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { ActivityModel } from "#contracts/teams/cockpit/activities.ts"
import activities from "#server/api/teams/cockpit/activities.routes.ts"
import { ActivityReadRepository } from "#server/infrastructure/analytics/repositories/activity-read-repository.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { logSignup, statementsOf } from "../../../../analytics/queries/support.ts"
import { logEvent } from "../../../../analytics/repositories/journal.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../../support/index.ts"
import { range, read } from "./support.ts"

withDatabase()
testApp(activities)

const PATH = "/api/teams/dashboard/activity"
const TODAY = "2026-12-10"
const ago = (days: number): CalendarDate => addDays(TODAY, -days)
const boom = () => new pg.DatabaseError("boom", 4, "error")

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-10T14:20:00Z") }))
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const check = (title: string, body: () => Promise<void>) => it(title, inRollback(body))
const open = (query = "", status = 200) => read<ActivityModel>(`${PATH}${query}`, status)

type Aggregate = {
  role?: string
  school_id?: number
  dau?: number
  wau?: number
  mau?: number
  actives?: [fromHour: number, value: number]
}
const aggregate = (day: CalendarDate, { role = "student", school_id, actives = [0, 0], ...given }: Aggregate = {}) =>
  create("analytics_daily_actives", {
    day,
    role,
    school_id: school_id ?? null,
    all_schools: school_id === undefined,
    dau: 0,
    wau: 0,
    mau: 0,
    actives_by_hour: range(0, 24).map((hour) => (hour >= actives[0] ? actives[1] : 0)),
    signups_by_hour: Array(24).fill(0),
    exercises_by_hour: Array(24).fill(0),
    ...given,
  })
async function thirtyDays() {
  for (const back of range(1, 31)) await aggregate(ago(back), { dau: 10 + back, wau: 50 + back, mau: 100 + back })
}
const active = (user_id: number, role = "student") => logEvent("active_day", { at: TODAY, user_id, role })
const fact = (user_id: number, day: CalendarDate, active_offsets: number[], school_id: number | null = null) =>
  create("analytics_student_facts", { user_id, school_id, signed_up_on: day, signed_up_at: startOfDay(day), active_offsets })
const tile = ({ today }: ActivityModel, key: string) => today?.tiles.find((one) => one.key === key)
/** Les signalements reçus pendant le test. */
function reports(): unknown[] {
  const kept: unknown[] = []
  const subscriber = { report: (_: unknown, { context }: { context: object }) => void kept.push(context) }
  errorReporter.subscribe(subscriber)
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  return kept
}

check("l'équipe seule : 404 pour les autres comptes, la connexion pour un visiteur", () =>
  expectRights(`GET ${PATH}`, { visitor: 401, student: 404, teacher: 404, school_admin: 404, team: 200 }),
)

check("aujourd'hui compte les comptes actifs de chaque rôle dans le journal, sans aucun cumul", async () => {
  for (const id of [1, 2, 3]) await active(id)
  await logEvent("active_day", { at: new Date("2026-12-10T03:00:00Z"), user_id: 1 })
  await logEvent("followup_viewed", { at: TODAY, user_id: 50, role: "teacher" })
  await logEvent("login_succeeded", { at: TODAY, user_id: 70, role: "school_admin" })
  const { today } = await open()
  expect(today?.hour).toBe(14)
  expect(today?.tiles.map(({ key, value }) => [key, value])).toEqual([
    ["students", 3],
    ["teachers", 1],
    ["schoolAdmins", 1],
    ["signups", 0],
    ["exercises", 0],
  ])
})

check("les inscriptions et les exercices terminés du jour", async () => {
  await logSignup(11, { at: TODAY, role: "student" })
  await logSignup(12, { at: TODAY, role: "student" })
  await logSignup(13, { at: TODAY, role: "teacher" })
  for (const _ of range(0, 4)) await logEvent("exercise_completed", { at: TODAY, user_id: 11 })
  const model = await open()
  expect([tile(model, "signups")?.value, tile(model, "exercises")?.value]).toEqual([3, 4])
})

check("hier et J-7 se lisent à la même heure ; un jour sans cumul vaut null, jamais 0", async () => {
  await active(1)
  await active(2)
  expect(tile(await open(), "students")).toEqual({ key: "students", value: 2, yesterday: null, lastWeek: null })
  await aggregate(ago(1), { dau: 9, actives: [14, 5] })
  await aggregate(ago(7), { dau: 9, actives: [15, 2] })
  expect(tile(await open(), "students")).toEqual({ key: "students", value: 2, yesterday: 5, lastWeek: 0 })
})

check("le filtre de rôle ne garde que ses tuiles", async () => {
  expect((await open("?role=teacher")).today?.tiles.map(({ key }) => key)).toEqual(["teachers", "signups"])
})

check("30 jours par défaut, tous rôles et tous établissements : DAU, WAU, MAU et ratio", async () => {
  await thirtyDays()
  const { period, role, actives, frame } = await open()
  expect(period).toMatchObject({ preset: "30d", to: TODAY })
  expect([role, frame?.school]).toEqual(["all", null])
  expect(actives).toMatchObject({ wau: 51, mau: 101, lastDay: ago(1), dauAverage: 25 })
  expect(actives?.ratio).toBeCloseTo(24.8, 1)
})

check("sept jours : six jours clos et le jour en cours", async () => {
  await thirtyDays()
  await active(1)
  const { period, actives } = await open("?period=7d")
  expect([period.from, period.to]).toEqual([ago(6), TODAY])
  expect(actives?.series.map(({ day }) => day)).toEqual([6, 5, 4, 3, 2, 1].map(ago))
  expect(actives?.liveDau).toBe(1)
})

check("un jour sans cumul manque dans la série ; les chiffres s'arrêtent au dernier jour cumulé", async () => {
  for (const back of range(1, 9)) if (back !== 5 && back !== 1) await aggregate(ago(back), { dau: 3 })
  const { frame, actives } = await open("?period=7d")
  expect(actives?.series.map(({ day }) => day)).toEqual([6, 4, 3, 2].map(ago))
  expect(frame?.rolledThrough).toBe("2026-12-08")
})

check("sans aucun cumul, ni date ni moyenne", async () => {
  const { frame, actives, failed } = await open()
  expect(frame).toMatchObject({ firstDay: null, rolledThrough: null, schools: [] })
  expect(actives).toMatchObject({ dauAverage: null, wau: null, mau: null, ratio: null, series: [] })
  expect(failed).toBe(false)
})

check("une période qui commence avant la mesure est raccourcie et le dit", async () => {
  for (const back of range(1, 11)) await aggregate(ago(back), { dau: 5, wau: 5, mau: 5 })
  expect((await open()).period).toMatchObject({ from: "2026-11-30", clampedFrom: "2026-11-30" })
})

check("hier seul, et aujourd'hui avec le DAU en direct", async () => {
  await aggregate(ago(1), { dau: 5, wau: 40, mau: 100 })
  for (const id of [1, 2, 3, 4]) await active(id)
  expect((await open("?period=yesterday")).period).toMatchObject({ from: ago(1), to: ago(1) })
  expect((await open("?period=today")).actives).toMatchObject({ dauAverage: 4, wau: 40, mau: 100, ratio: 4, lastDay: ago(1) })
})

check("des paramètres hostiles valent 30 jours et répondent 200", async () => {
  for (const query of [
    "?period=custom&from=2026-13-40&to[]=",
    "?period[]=7d",
    "?period[a]=b",
    "?period=custom&from[a]=1&to=2026-12-01",
    "?role[]=x&school[]=y&all_days[]=1",
    "?population[]=a&cohort_from[]=b",
  ])
    expect(await open(query), query).toMatchObject({ period: { preset: "30d" }, role: "all", allDays: false })
})

check("une plage à l'envers et trop longue est remise en ordre et bornée à 366 jours", async () => {
  expect((await open("?period=custom&from=2026-12-01&to=2025-01-01")).period).toMatchObject({
    preset: "custom",
    from: "2025-12-01",
    to: "2026-12-01",
  })
})

check("un rôle d'un établissement ; aucun identifiant interne dans la réponse", async () => {
  const [alpha, beta] = [await create("schools", { name: "Alpha" }), await create("schools", { name: "Beta" })]
  for (const back of range(1, 31)) {
    await aggregate(ago(back), { role: "teacher", dau: 20, wau: 20, mau: 20 })
    await aggregate(ago(back), { dau: 90, wau: 90, mau: 90 })
    await aggregate(ago(back), { role: "teacher", school_id: alpha.id, dau: 3, wau: 4, mau: 5 })
    await aggregate(ago(back), { role: "teacher", school_id: beta.id, dau: 17, wau: 17, mau: 17 })
  }
  const model = await open(`?school=${alpha.public_id}&role=teacher`)
  expect(model).toMatchObject({ role: "teacher", actives: { mau: 5, wau: 4, dauAverage: 3 } })
  expect(model.frame).toMatchObject({
    school: alpha.public_id,
    schools: [
      { publicId: alpha.public_id, name: "Alpha" },
      { publicId: beta.public_id, name: "Beta" },
    ],
  })
  expect(model.actives?.series).toHaveLength(29)
  expect(JSON.stringify(model)).not.toMatch(/"(id|userId|schoolId)":/)
})

check("un établissement inconnu, mal formé ou supprimé et un rôle inconnu donnent les chiffres de tous", async () => {
  await thirtyDays()
  const { id, public_id } = await create("schools")
  await db().deleteFrom("schools").where("id", "=", id).execute()
  for (const query of ["?school=inconnu", `?school=${public_id}`, `?school=${encodeURIComponent("x' OR 1=1 --")}`, "?role=nimporte"]) {
    const model = await open(query)
    expect(model.actives?.mau, query).toBe(101)
    expect(model.frame?.school, query).toBeNull()
  }
})

check("la recherche de l'écran est reportée, sans la semaine ni la liste dépliée", async () => {
  const model = await open("?population=teachers&cohort_from=2026-11-01&cohort_to=2026-11-07&all_days=1&week=2026-11-16&intrus=1")
  expect(model.query).toEqual({ population: "teachers", cohort_from: "2026-11-01", cohort_to: "2026-11-07" })
  expect(model).toMatchObject({ allDays: true, askedWeek: "2026-11-16", cohort: { from: "2026-11-01", to: "2026-11-07" } })
})

check("un bloc en échec répond 500, les autres se lisent", async () => {
  await thirtyDays()
  await active(1)
  for (const [method, block] of [
    ["dailyActives", "actives"],
    ["todayCounts", "today"],
    ["cohortReturns", "retention"],
  ] as const) {
    const kept = reports()
    const spy = vi.spyOn(ActivityReadRepository.prototype, method).mockRejectedValue(boom())
    const model = await open("?period=yesterday", 500)
    spy.mockRestore()
    expect(model.failed, method).toBe(true)
    for (const one of ["frame", "today", "actives", "retention"] as const)
      expect(model[one] === null, `${method} ${one}`).toBe(one === block)
    expect(kept).toEqual([{ screen: "cockpit_activity", block: block === "actives" ? "period" : block }])
  }
})

check("sans repères ou sans l'établissement demandé, aucun chiffre ne paraît", async () => {
  await thirtyDays()
  const { public_id } = await create("schools")
  for (const method of ["rolledThrough", "schoolIdFor"] as const) {
    const kept = reports()
    const spy = vi.spyOn(ActivityReadRepository.prototype, method).mockRejectedValue(boom())
    const model = await open(`?school=${public_id}`, 500)
    spy.mockRestore()
    expect(model, method).toMatchObject({ failed: true, frame: null, today: null, actives: null, retention: null })
    expect(kept).toEqual([{ screen: "cockpit_activity", block: "frame" }])
  }
})

check("seul un refus est une page introuvable ; un autre code est signalé et répond 500", async () => {
  await thirtyDays()
  const kept = reports()
  vi.spyOn(BuildActivity.prototype, "today").mockResolvedValue(failure("unavailable"))
  expect(await open("", 500)).toMatchObject({ today: null, actives: { mau: 101 } })
  expect(kept).toEqual([{ screen: "cockpit_activity", block: "today" }])
  vi.spyOn(BuildActivity.prototype, "today").mockResolvedValue(failure("forbidden"))
  await open("", 404)
})

check("un refus de la policy est une page introuvable", async () => {
  vi.spyOn(ReadCockpitPolicy.prototype, "call").mockReturnValue(failure("forbidden"))
  await open("", 404)
})

check("15 requêtes au plus, et le journal ne se lit que pour le jour en cours", async () => {
  await thirtyDays()
  const { public_id } = await create("schools")
  await active(1)
  const member = await signInAs("team")
  const spy = vi.spyOn(pg.Client.prototype, "query")
  const statements = await statementsOf(() => member.get(`${PATH}?period=90d&school=${public_id}`))
  expect(statements.length, statements.join("\n")).toBeLessThanOrEqual(15)
  spy.mockRestore()

  const reads = vi.spyOn(pg.Client.prototype, "query")
  await member.get(`${PATH}?period=90d&school=${public_id}`)
  const journal = reads.mock.calls.map((call: unknown[]) => JSON.stringify(call)).filter((call) => call.includes("analytics_events"))
  expect(journal.length).toBeGreaterThan(0)
  for (const call of journal) {
    expect(call).toContain(TODAY)
    expect(call).not.toContain(ago(90))
  }
})

check("rétention des élèves : un jour que la cohorte n'a pas atteint vaut null", async () => {
  await aggregate(ago(1), { dau: 1, wau: 1, mau: 1 })
  const day = ago(20)
  await fact(1, day, [1, 7])
  await fact(2, day, [1])
  await fact(3, day, [])
  await fact(4, day, [])
  const { retention } = await open(`?cohort_from=${day}&cohort_to=${day}`)
  expect(retention).toMatchObject({ population: "students", size: 4 })
  expect([1, 2, 7, 14, 30].map((step) => retention?.rates[step - 1])).toEqual([50, 0, 25, 0, null])
})

check("rétention des enseignants : une autre population, une autre mesure", async () => {
  await aggregate(ago(1), { role: "teacher", dau: 1, wau: 1, mau: 1 })
  const day = ago(20)
  await create("analytics_teacher_facts", { user_id: 1, signed_up_on: day, active_offsets: [2] })
  await create("analytics_teacher_facts", { user_id: 2, signed_up_on: day, active_offsets: [] })
  await fact(3, day, [2])
  const { retention } = await open(`?population=teachers&cohort_from=${day}&cohort_to=${day}`)
  expect(retention).toMatchObject({ population: "teachers", size: 2 })
  expect(retention?.rates[1]).toBe(50)
})

check("une population inconnue ou en tableau vaut les élèves", async () => {
  for (const query of ["?population[]=teachers", "?population[a]=b", "?population=admins"])
    expect((await open(query)).retention?.population, query).toBe("students")
})

check("le filtre d'établissement vaut aussi pour la cohorte", async () => {
  await aggregate(ago(1), { dau: 1, wau: 1, mau: 1 })
  const { id, public_id } = await create("schools")
  const day = ago(20)
  await fact(1, day, [1], id)
  await fact(2, day, [], id)
  await fact(3, day, [1], id + 1)
  await fact(4, day, [1])
  const { retention } = await open(`?cohort_from=${day}&cohort_to=${day}&school=${public_id}`)
  expect([retention?.size, retention?.rates[0]]).toEqual([2, 50])
})

check("la cohorte par défaut : 7 jours qui finissent 30 jours avant le dernier jour cumulé ; vide, sa taille vaut 0", async () => {
  await aggregate(ago(1), { dau: 1, wau: 1, mau: 1 })
  expect(await open()).toMatchObject({ cohort: { from: ago(37), to: ago(31) }, retention: { size: 0 } })
  await fact(1, ago(31), [1])
  expect((await open()).retention?.size).toBe(1)
})
