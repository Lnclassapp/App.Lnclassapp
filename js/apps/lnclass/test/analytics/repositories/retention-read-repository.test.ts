import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import type { CohortRetention } from "@lnclass/domain/analytics/entities/cohort-retention"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import type { RetentionPopulation, RetentionSplit } from "@lnclass/domain/analytics/ports/retention-read-port"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { afterAll, beforeAll, expect, test } from "vitest"
import { RetentionReadRepository } from "#server/infrastructure/analytics/repositories/retention-read-repository.ts"
import { logSignup } from "./journal.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const asOf = new SchoolWeek({ monday: "2026-11-30" })
const COHORT = "2026-11-02"
const day = (days: number) => addDays(COHORT, days)
const cohorts = (population: RetentionPopulation = "students", split?: RetentionSplit) =>
  new RetentionReadRepository().cohorts({ population, asOf, ...(split && { split }) })
const student = (user_id: number, signed_up_on: CalendarDate, given: { school_id?: number; classroom_id?: number } = {}) =>
  create("analytics_student_facts", { user_id, signed_up_on, signed_up_at: new Date(`${signed_up_on}T08:00:00Z`), ...given })
const active = (user_id: number, week_start: CalendarDate, role = "student") =>
  create("analytics_weekly_actives", { week_start, user_id, role })
const only = (list: readonly CohortRetention[] | undefined): CohortRetention => {
  if (list?.length !== 1 || !list[0]) throw new Error("une seule cohorte attendue")
  return list[0]
}
const segments = (result: ReadonlyMap<string | null, unknown>) => new Set(result.keys())

test(
  "4 inscrits dont 1 actif à S+1 donnent 25 %, un pas non atteint reste vide",
  inRollback(async () => {
    for (let n = 0; n < 4; n++) await student(n + 1, day(n))
    await active(1, day(7))
    await active(2, day(14))
    const cohort = only((await cohorts()).get(null))
    expect([cohort.monday, cohort.size]).toEqual([COHORT, 4])
    expect([1, 2, 3, 6].map((step) => cohort.rate(step, { asOf }))).toEqual([25, 25, 0, null])
  }),
)

test(
  "la semaine d'inscription et celles d'après la semaine choisie ne comptent pas",
  inRollback(async () => {
    await student(1, COHORT)
    await active(1, COHORT)
    await active(1, addDays(asOf.monday, 7))
    expect(only((await cohorts()).get(null)).actives).toEqual(new Map())
  }),
)

test(
  "seules les 8 dernières cohortes jusqu'à la semaine choisie sont lues, les plus anciennes d'abord",
  inRollback(async () => {
    await student(1, day(-8 * 7))
    await student(4, COHORT)
    await student(2, day(-7))
    await student(3, addDays(asOf.sunday, 1))
    expect((await cohorts()).get(null)?.map((cohort) => cohort.monday)).toEqual([day(-7), COHORT])
  }),
)

test(
  "un enseignant est actif par une ligne enseignant de l'agrégat, jamais par une ligne élève",
  inRollback(async () => {
    await logSignup(10, { at: day(1), role: "teacher" })
    await logSignup(11, { at: day(1), role: "teacher" })
    await active(10, day(7), "teacher")
    await active(11, day(7), "student")
    const cohort = only((await cohorts("teachers")).get(null))
    expect([cohort.size, cohort.rate(1, { asOf })]).toEqual([2, 50])
  }),
)

test(
  "par école, niveau ou source : une liste de cohortes par segment",
  inRollback(async () => {
    const school = await create("schools", { name: "Lycée Savane" })
    const level = await create("levels", { name: "Niveau test" })
    const classroom = await create("classrooms", { school_id: school.id, level_id: level.id })
    await student(1, COHORT, { school_id: school.id, classroom_id: classroom.id })
    await student(2, COHORT)
    await logSignup(1, { at: COHORT, properties: { source: "whatsapp" } })
    await active(1, day(7))
    const bySchool = await cohorts("students", "school")
    expect(segments(bySchool)).toEqual(new Set([null, "Lycée Savane"]))
    expect(only(bySchool.get("Lycée Savane")).rate(1, { asOf })).toBe(100)
    expect(segments(await cohorts("students", "level"))).toEqual(new Set([null, "Niveau test"]))
    expect(only((await cohorts("students", "source")).get("whatsapp")).size).toBe(1)
  }),
)

test(
  "un enseignant est rangé au niveau de sa première classe",
  inRollback(async () => {
    const teacher = await create("users", { role: "teacher" })
    const level = await create("levels", { name: "Niveau enseignant" })
    const classroom = await create("classrooms", { level_id: level.id })
    await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: classroom.id })
    await logSignup(teacher.id, { at: COHORT, role: "teacher" })
    await logSignup(999_001, { at: COHORT, role: "teacher" })
    expect(segments(await cohorts("teachers", "level"))).toEqual(new Set([null, "Niveau enseignant"]))
  }),
)

test(
  "un découpage inconnu est refusé ; sans inscrit, rien",
  inRollback(async () => {
    expect(await cohorts()).toEqual(new Map())
    await expect(cohorts("students", "nope" as RetentionSplit)).rejects.toThrow("nope")
  }),
)
