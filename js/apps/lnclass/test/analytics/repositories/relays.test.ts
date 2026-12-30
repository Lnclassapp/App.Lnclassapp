import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { Door } from "@lnclass/domain/analytics/entities/door"
import { Feature } from "@lnclass/domain/analytics/entities/feature"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { afterAll, beforeAll, expect, test, vi } from "vitest"
import { AarrrReadRepository } from "#server/infrastructure/analytics/repositories/aarrr-read-repository.ts"
import { ContentStatsReadRepository } from "#server/infrastructure/analytics/repositories/content-stats-read-repository.ts"
import { FeatureUsageReadRepository } from "#server/infrastructure/analytics/repositories/feature-usage-read-repository.ts"
import { SchoolHealthReadRepository } from "#server/infrastructure/analytics/repositories/school-health-read-repository.ts"
import { TeacherFunnelReadRepository } from "#server/infrastructure/analytics/repositories/teacher-funnel-read-repository.ts"
import { TeamInboxReadRepository } from "#server/infrastructure/analytics/repositories/team-inbox-read-repository.ts"
import { UserUsageReadRepository } from "#server/infrastructure/analytics/repositories/user-usage-read-repository.ts"
import { logEvent, logSignup } from "./journal.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const period = { from: "2026-11-07", to: "2026-12-06" }
const week = new SchoolWeek({ monday: "2026-11-30" })
const everyKey = <K extends string, V>(keys: readonly K[], value: V) => Object.fromEntries(keys.map((key) => [key, value]))

test("l'entonnoir des élèves passe ses filtres à la requête, null par défaut", async () => {
  const funnel = vi.fn().mockResolvedValue([])
  const repository = new AarrrReadRepository({ aarrr: { funnel } })
  await repository.funnel(period)
  await repository.funnel({ ...period, schoolId: 3 })
  expect(funnel.mock.calls).toEqual([[{ ...period, schoolId: null, classroomId: null }], [{ ...period, schoolId: 3, classroomId: null }]])
})

test("l'entonnoir des enseignants et la santé des écoles passent la semaine à leur requête et rendent sa réponse", async () => {
  const [health, funnel] = [[], { steps: [], drops: [], channels: [] }]
  const [call, read] = [vi.fn().mockResolvedValue(health), vi.fn().mockResolvedValue(funnel)]
  expect(await new SchoolHealthReadRepository({ query: { call } }).schools({ week })).toBe(health)
  expect(await new TeacherFunnelReadRepository({ query: { funnel: read } }).funnel({ week })).toBe(funnel)
  expect([call.mock.calls, read.mock.calls]).toEqual([[[{ week }]], [[{ week }]]])
})

test("les contenus passent la période, et la limite, à la requête", async () => {
  const none = { rows: [], total: 0 }
  const totals = { exercisesDoneEnough: 4, abandonmentRate: null, lessonsWithoutPractice: 2 }
  const labels = { levels: [], materials: [] }
  const query = {
    weakExercises: vi.fn().mockResolvedValue(none),
    totals: vi.fn().mockResolvedValue(totals),
    coverage: vi.fn().mockResolvedValue([]),
    labels: vi.fn().mockResolvedValue(labels),
  }
  const repository = new ContentStatsReadRepository({ query })
  expect(await repository.weakExercises({ ...period, limit: 3 })).toBe(none)
  expect(await repository.totals(period)).toBe(totals)
  expect(await repository.coverage(period)).toEqual([])
  expect(await repository.labels()).toBe(labels)
  expect(query.weakExercises).toHaveBeenCalledExactlyOnceWith({ ...period, limit: 3 })
  expect(query.totals).toHaveBeenCalledExactlyOnceWith(period)
  expect(query.coverage).toHaveBeenCalledExactlyOnceWith(period)
})

test(
  "les contenus d'un catalogue vide : rien à corriger",
  inRollback(async () => {
    const repository = new ContentStatsReadRepository()
    expect(await repository.weakExercises({ ...period, limit: 5 })).toEqual({ rows: [], total: 0 })
    expect(await repository.totals(period)).toEqual({ exercisesDoneEnough: 0, abandonmentRate: null, lessonsWithoutPractice: 0 })
    expect(await repository.coverage(period)).toEqual([])
  }),
)

test(
  "un journal vide répond pour chaque fonctionnalité et chaque porte, sans donnée",
  inRollback(async () => {
    const repository = new FeatureUsageReadRepository()
    const empty = everyKey(Feature.ALL, { users: 0, base: 0, activeDays: null })
    expect(await repository.adoption({ segment: "students", ...period })).toEqual(empty)
    expect(await repository.retentionS4({ segment: "teachers", week })).toEqual(everyKey(Feature.ALL, null))
    expect(await repository.interest(period)).toEqual(everyKey(Door.ALL, 0))
  }),
)

test(
  "l'usage des fonctionnalités rend ce que la requête lit",
  inRollback(async () => {
    await create("analytics_weekly_actives", { week_start: week.monday, user_id: 1, role: "student" })
    await logEvent("exercise_started", { at: week.monday, user_id: 1 })
    const adoption = await new FeatureUsageReadRepository().adoption({ segment: "students", ...period })
    expect(adoption.practice).toEqual({ users: 1, base: 1, activeDays: 1 })
  }),
)

test(
  "« À traiter » rend toutes les sortes par défaut, ou les seules permises",
  inRollback(async () => {
    const student = await create("users")
    await create("account_deletion_requests", { user_id: student.id, requested_on: toCalendarDate(new Date()), recorded_by_id: student.id })
    await create("school_join_requests", { status: "pending", teacher_id: (await create("users", { role: "teacher" })).id })
    const kinds = async (repository: TeamInboxReadRepository) =>
      (await repository.pendingItems({ limit: 5 })).map((item) => item.kind).sort()
    expect(await kinds(new TeamInboxReadRepository())).toEqual(["deletion_request", "pending_teacher"])
    expect(await kinds(new TeamInboxReadRepository({ kinds: ["pending_teacher"] }))).toEqual(["pending_teacher"])
  }),
)

test(
  "les chiffres de l'accueil viennent de la requête",
  inRollback(async () => {
    const date = "2026-12-09"
    await logSignup(1, { at: date })
    await logEvent("exercise_completed", { at: date, user_id: 1 })
    const repository = new TeamInboxReadRepository()
    expect(await repository.signupsOn({ date })).toBe(1)
    expect(await repository.learnersBetween({ from: date, to: date })).toBe(1)
    expect(await repository.learnersBetween({ from: "2026-12-01", to: "2026-12-02" })).toBeNull()
    expect(await repository.atRiskSchoolsCount({ week })).toBe(0)
  }),
)

// L'onglet « Utilisateurs ».
const TODAY = "2026-12-10"
const usage = new UserUsageReadRepository()
const pupil = async (attributes: Parameters<typeof create<"users">>[1] = {}) => {
  const school = await create("schools", { name: "Lycée Alpha" })
  const classroom = await create("classrooms", { school_id: school.id, name: "3ème A" })
  const student = await create("users", attributes)
  await create("classroom_students", { classroom_id: classroom.id, student_id: student.id, primary: true })
  return { school, student }
}

test(
  "la liste, les 10 à appeler, les écoles et les classes viennent de la requête",
  inRollback(async () => {
    const now = new Date()
    const { school, student } = await pupil({ created_at: now })
    const filters = { school: null, classroom: null, segment: null, app: null }
    const ids = (rows: readonly { userId: number }[]) => rows.map((row) => row.userId)
    expect(ids((await usage.page({ role: "students", filters, page: 1, today: toCalendarDate(now) })).rows)).toEqual([student.id])
    const candidates = await usage.callCandidates({ role: "students", today: toCalendarDate(now) })
    expect([ids(candidates.heavy), ids(candidates.new), ids(candidates.dropped)]).toEqual([[], [student.id], []])
    expect((await usage.schools({ role: "students" })).map((choice) => choice.name)).toEqual(["Lycée Alpha"])
    expect((await usage.classrooms({ schoolPublicId: school.public_id })).map((choice) => choice.name)).toEqual(["3ème A"])
    expect(await usage.measuredSince()).toBeNull()
  }),
)

test(
  "find lit une personne de tout rôle hors équipe ; inconnue, anonymisée ou de l'équipe : null",
  inRollback(async () => {
    const { student } = await pupil({ contact: "0701020304" })
    const teacher = await create("users", { role: "teacher" })
    const anonymous = await create("users", { anonymized_at: new Date() })
    const member = await create("users", { role: "team" })
    const find = (publicId: string) => usage.find({ publicId, today: TODAY })
    expect(await find(student.public_id)).toMatchObject({
      userId: student.id,
      role: "student",
      contact: "0701020304",
      schoolName: "Lycée Alpha",
      classroomName: "3ème A",
    })
    expect(await find(teacher.public_id)).toMatchObject({ role: "teacher" })
    for (const publicId of ["nope", anonymous.public_id, member.public_id, null, 12, ["a"], { a: 1 }])
      expect([publicId, await find(publicId as string)]).toEqual([publicId, null])
  }),
)

test(
  "les actions récentes : nom et heure seulement, de la plus récente, 30 au plus, sans le jour d'activité",
  inRollback(async () => {
    const user_id = (await create("users")).id
    const at = (minutes: number) => new Date(Date.UTC(2026, 11, 9, 12, minutes))
    for (let n = 0; n < 35; n++) await logEvent("lesson_read", { at: at(n), user_id, properties: { course_id: 4242 } })
    await logEvent("active_day", { at: new Date("2026-12-09T23:00:00Z"), user_id })
    await logEvent("lesson_read", { at: at(50), user_id: (await create("users")).id })
    const events = await usage.recentEvents({ userId: user_id })
    expect(events).toEqual(Array.from({ length: 30 }, (_, index) => ({ name: "lesson_read", occurredAt: at(34 - index) })))
    expect(await usage.recentEvents({ userId: user_id, limit: 5 })).toHaveLength(5)
  }),
)
