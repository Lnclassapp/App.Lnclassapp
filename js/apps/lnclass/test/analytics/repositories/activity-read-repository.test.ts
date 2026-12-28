import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { addDays, type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"
import pg from "pg"
import { afterAll, beforeAll, expect, test, vi } from "vitest"
import { ActivityReadRepository } from "#server/infrastructure/analytics/repositories/activity-read-repository.ts"
import { logEvent, logSignup } from "./journal.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const DAY = "2026-12-10"
const ago = (days: number): CalendarDate => addDays(DAY, -days)
const repository = new ActivityReadRepository()
const hourly = (fromHour: number, value: number) => Array.from({ length: 24 }, (_, hour) => (hour >= fromHour ? value : 0))

type Aggregate = {
  schoolId?: number
  dau?: number
  wau?: number
  mau?: number
  actives?: number[]
  signups?: number[]
  exercises?: number[]
}
const aggregate = (day: CalendarDate, role: string, given: Aggregate = {}) =>
  create("analytics_daily_actives", {
    day,
    role,
    school_id: given.schoolId ?? null,
    all_schools: given.schoolId === undefined,
    dau: given.dau ?? 0,
    wau: given.wau ?? 0,
    mau: given.mau ?? 0,
    actives_by_hour: given.actives ?? hourly(24, 0),
    signups_by_hour: given.signups ?? hourly(24, 0),
    exercises_by_hour: given.exercises ?? hourly(24, 0),
  })
const studentFact = (user_id: number, signed_up_on: CalendarDate, active_offsets: number[], school_id: number | null = null) =>
  create("analytics_student_facts", { user_id, school_id, signed_up_on, signed_up_at: startOfDay(signed_up_on), active_offsets })
const teacherFact = (user_id: number, active_offsets: number[]) =>
  create("analytics_teacher_facts", { user_id, school_id: null, signed_up_on: ago(40), active_offsets })
const returns = (population: "students" | "teachers", schoolId: number | null = null, from = ago(40), to = from) =>
  repository.cohortReturns({ population, from, to, schoolId })

test(
  "une cohorte compte ses membres et ceux actifs à chaque décalage, en une requête",
  inRollback(async () => {
    for (const [index, offsets] of [[1, 7], [1], [], [30]].entries()) await studentFact(index + 1, ago(40), offsets)
    await studentFact(5, ago(50), [1])
    await studentFact(6, ago(39), [1])
    const queries = vi.spyOn(pg.Client.prototype, "query")
    const result = await returns("students")
    expect(queries).toHaveBeenCalledTimes(1)
    queries.mockRestore()
    expect(result.size).toBe(4)
    expect([...result.returns.keys()]).toEqual(Array.from({ length: 30 }, (_, index) => index + 1))
    expect([1, 2, 7, 14, 30].map((offset) => result.returns.get(offset))).toEqual([2, 0, 1, 0, 1])
  }),
)

test(
  "la cohorte des enseignants lit leurs propres faits",
  inRollback(async () => {
    await teacherFact(1, [2])
    await teacherFact(2, [])
    await studentFact(3, ago(40), [2])
    const result = await returns("teachers", null, ago(41), ago(39))
    expect([result.size, result.returns.get(2)]).toEqual([2, 1])
  }),
)

test(
  "la cohorte d'une école ne garde que ses membres ; vide, elle a une taille et des retours nuls",
  inRollback(async () => {
    await studentFact(1, ago(40), [1], 7)
    await studentFact(2, ago(40), [1], 8)
    await studentFact(3, ago(40), [], 8)
    const result = await returns("students", 8)
    expect([result.size, result.returns.get(1)]).toEqual([2, 1])
    const empty = await returns("students", 9)
    expect([empty.size, new Set(empty.returns.values())]).toEqual([0, new Set([0])])
  }),
)

test("une population inconnue est refusée", async () => {
  await expect(returns("admins" as "students")).rejects.toThrow("population inconnue")
})

const ZERO = { students: 0, teachers: 0, schoolAdmins: 0, signups: 0, exercises: 0 }

test(
  "le jour : comptes actifs distincts par rôle, inscriptions et exercices, de ce jour seulement",
  inRollback(async () => {
    for (const user_id of [1, 2, 3]) await logEvent("active_day", { at: DAY, user_id })
    await logEvent("active_day", { at: new Date("2026-12-10T05:00:00Z"), user_id: 1 })
    await logEvent("followup_viewed", { at: DAY, user_id: 50, role: "teacher" })
    await logEvent("lesson_read", { at: DAY, user_id: 51, role: "teacher" })
    await logEvent("login_succeeded", { at: DAY, user_id: 70, role: "school_admin" })
    await logSignup(4, { at: DAY })
    await logSignup(5, { at: DAY })
    await logSignup(52, { at: DAY, role: "teacher" })
    for (let n = 0; n < 4; n++) await logEvent("exercise_completed", { at: DAY, user_id: 1 })
    await logEvent("active_day", { at: ago(1), user_id: 9 })
    await logEvent("exercise_completed", { at: ago(1), user_id: 9 })
    expect(await repository.todayCounts({ day: DAY, schoolId: null })).toEqual({
      students: 3,
      teachers: 1,
      schoolAdmins: 1,
      signups: 3,
      exercises: 4,
    })
  }),
)

test(
  "le jour est nul sur un journal vide et filtre par école",
  inRollback(async () => {
    expect(await repository.todayCounts({ day: DAY, schoolId: null })).toEqual(ZERO)
    await logEvent("active_day", { at: DAY, user_id: 1, school_id: 7 })
    await logEvent("active_day", { at: DAY, user_id: 2, school_id: 8 })
    expect(await repository.todayCounts({ day: DAY, schoolId: 7 })).toMatchObject({ students: 1 })
    expect(await repository.todayCounts({ day: DAY, schoolId: null })).toMatchObject({ students: 2 })
  }),
)

test(
  "à une heure donnée : les séries horaires lues à cette heure et additionnées sur les rôles",
  inRollback(async () => {
    const day = ago(1)
    await aggregate(day, "student", { dau: 9, actives: hourly(14, 5), signups: hourly(10, 2), exercises: hourly(14, 7) })
    await aggregate(day, "teacher", { actives: hourly(9, 3), signups: hourly(12, 1) })
    await aggregate(day, "school_admin", { actives: hourly(15, 1) })
    const at = (hour: number) => repository.countsAtHour({ day, hour, schoolId: null })
    expect(await at(14)).toEqual({ students: 5, teachers: 3, schoolAdmins: 0, signups: 3, exercises: 7 })
    expect((await at(13))?.students).toBe(0)
    expect((await at(23))?.students).toBe(5)
  }),
)

test(
  "à une heure donnée : la ligne de l'école, null seulement si le jour n'est pas agrégé",
  inRollback(async () => {
    await aggregate(ago(1), "student", { actives: hourly(0, 4) })
    await aggregate(ago(1), "student", { schoolId: 7, actives: hourly(0, 2) })
    const at = (day: CalendarDate, schoolId: number | null) => repository.countsAtHour({ day, hour: 5, schoolId })
    expect((await at(ago(1), 7))?.students).toBe(2)
    expect(await at(ago(1), 99)).toEqual(ZERO)
    expect(await at(ago(2), null)).toBeNull()
    expect(await at(ago(2), 7)).toBeNull()
  }),
)

test(
  "les actifs quotidiens additionnent les rôles choisis par jour, dans l'ordre, pour les jours agrégés seulement",
  inRollback(async () => {
    await aggregate(ago(1), "student", { dau: 12, wau: 22, mau: 32 })
    await aggregate(ago(1), "student", { schoolId: 7, dau: 4, wau: 5, mau: 6 })
    await aggregate(ago(1), "school_admin", { dau: 2, wau: 2, mau: 2 })
    await aggregate(ago(3), "student", { dau: 10, wau: 20, mau: 30 })
    await aggregate(ago(3), "teacher", { dau: 1, wau: 2, mau: 3 })
    const read = (roles: string[], schoolId: number | null = null, from = ago(5), to = DAY) =>
      repository.dailyActives({ from, to, roles, schoolId })
    expect(await read(["student", "teacher"])).toEqual([
      { day: ago(3), dau: 11, wau: 22, mau: 33 },
      { day: ago(1), dau: 12, wau: 22, mau: 32 },
    ])
    expect(await read(["student"], 7)).toEqual([{ day: ago(1), dau: 4, wau: 5, mau: 6 }])
    expect(await read(["student"], null, ago(2), ago(2))).toEqual([])
    expect(await read(["team"])).toEqual([])
  }),
)

test(
  "premier et dernier jours agrégés, null sans aucun",
  inRollback(async () => {
    expect([await repository.firstRolledDay(), await repository.rolledThrough()]).toEqual([null, null])
    await aggregate(ago(5), "student")
    await aggregate(ago(1), "student")
    expect([await repository.firstRolledDay(), await repository.rolledThrough()]).toEqual([ago(5), ago(1)])
  }),
)

test(
  "les écoles actives depuis une date, par nom",
  inRollback(async () => {
    const [zeta, alpha, old] = [
      await create("schools", { name: "Zeta" }),
      await create("schools", { name: "Alpha" }),
      await create("schools", { name: "Ancienne" }),
    ]
    await aggregate(ago(1), "student", { schoolId: zeta.id })
    await aggregate(ago(2), "teacher", { schoolId: alpha.id })
    await aggregate(ago(1), "student")
    await aggregate(ago(100), "student", { schoolId: old.id })
    expect(await repository.activeSchools({ since: ago(89) })).toEqual([
      { publicId: alpha.public_id, name: "Alpha" },
      { publicId: zeta.public_id, name: "Zeta" },
    ])
  }),
)

test(
  "un identifiant public d'école se résout ; inconnu, mal formé ou autre qu'un texte : null",
  inRollback(async () => {
    const school = await create("schools")
    expect(await repository.schoolIdFor({ publicId: school.public_id })).toBe(school.id)
    for (const publicId of ["inconnu", "x' OR 1=1 --", [school.public_id], null, "a".repeat(200)])
      expect(await repository.schoolIdFor({ publicId })).toBeNull()
  }),
)
