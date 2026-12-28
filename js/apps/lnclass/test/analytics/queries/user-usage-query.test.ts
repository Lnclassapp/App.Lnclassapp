import type { UsersTable } from "@lnclass/db"
import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { UserUsageFilters, UserUsagePage, UserUsageRole } from "@lnclass/domain/analytics/ports/user-usage-read-port"
import { addDays, type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"
import type { Insertable } from "kysely"
import { expect } from "vitest"
import { UserUsageQuery } from "#server/infrastructure/analytics/queries/user-usage-query.ts"
import { check, joinClass, logActiveDay, logEvent, onTestDatabase, sole, statementsOf, update } from "./support.ts"

onTestDatabase()

const TODAY = "2026-12-10"
const ago = (days: number) => addDays(TODAY, -days)
const NOW = new Date("2026-12-10T09:00:00Z")
const NO_FILTERS: UserUsageFilters = { school: null, classroom: null, segment: null, app: null }
const query = new UserUsageQuery()

type Given = { classroomId?: number; created?: CalendarDate } & Partial<Insertable<UsersTable>>
async function setup() {
  const school = await create("schools", { name: "Lycée Alpha" })
  const classroom = await create("classrooms", { school_id: school.id, name: "3ème A" })
  const student = async ({ classroomId = classroom.id, created = ago(200), ...given }: Given = {}) => {
    const user = await create("users", { created_at: new Date(startOfDay(created).getTime() + 8 * 3_600_000), ...given })
    await joinClass(user.id, classroomId)
    return user
  }
  return { school, classroom, student }
}

const page = (role: UserUsageRole = "students", filters: Partial<UserUsageFilters> = {}, number = 1) =>
  query.page({ role, filters: { ...NO_FILTERS, ...filters }, page: number, today: TODAY })
const ids = (result: UserUsagePage) => result.rows.map((row) => row.userId)
const sorted = (result: UserUsagePage) => ids(result).sort((a, b) => a - b)
const row = async ({ id }: { id: number }) => sole((await page()).rows.filter((usage) => usage.userId === id))
const presence = (user: { id: number }, day: CalendarDate, seconds: number) =>
  create("analytics_daily_presences", { user_id: user.id, day, seconds, last_beat_at: startOfDay(day) })
const activeDays = async (user: { id: number }, count: number) => {
  for (let n = 0; n < count; n++) await logActiveDay(user.id, ago(n))
}
const teacherIn = async (...schoolIds: number[]) => {
  const teacher = await create("users", { role: "teacher" })
  for (const [index, school_id] of schoolIds.entries())
    await create("teacher_schools", { teacher_id: teacher.id, school_id, primary: index === 0 })
  return teacher
}

check("les élèves avec leur classe et leur école, le plus récemment actif d'abord, jamais actif en dernier", async () => {
  const { student } = await setup()
  const [a, b, c, d, e] = [await student(), await student(), await student(), await student(), await student()]
  await logActiveDay(a.id, ago(5))
  await logActiveDay(b.id, ago(1))
  await logEvent("lesson_read", { at: ago(3), user_id: c.id })
  const result = await page()
  expect(result.total).toBe(5)
  expect(ids(result)).toEqual([b.id, c.id, a.id, e.id, d.id])
  expect(result.rows[0]).toMatchObject({
    publicId: b.public_id,
    firstName: b.first_name,
    role: "student",
    contact: b.contact,
    classroomName: "3ème A",
    schoolName: "Lycée Alpha",
    otherSchoolsCount: 0,
    signedUpOn: ago(200),
  })
})

check("ni compte anonymisé ni membre de l'équipe, dans aucun rôle", async () => {
  const { student } = await setup()
  const kept = await student()
  await student({ anonymized_at: NOW })
  await create("users", { role: "team" })
  expect(ids(await page())).toEqual([kept.id])
  expect([await page("teachers"), await page("school_admins")]).toEqual([
    { rows: [], total: 0 },
    { rows: [], total: 0 },
  ])
})

check("enseignants et directions ont leur propre liste, sans exercices", async () => {
  const { school } = await setup()
  const teacher = await teacherIn(school.id)
  const admin = await create("users", { role: "school_admin" })
  await create("school_staffs", { user_id: admin.id, school_id: school.id })
  expect(ids(await page("teachers"))).toEqual([teacher.id])
  expect(sole((await page("school_admins")).rows)).toMatchObject({ userId: admin.id, schoolName: "Lycée Alpha", exercisesCompleted: null })
})

check("un enseignant de deux écoles : une ligne, l'école principale, « + 1 », trouvé par l'une ou l'autre", async () => {
  const { school } = await setup()
  const other = await create("schools", { name: "Collège Beta" })
  const teacher = await teacherIn(school.id, other.id)
  expect(sole((await page("teachers")).rows)).toMatchObject({ schoolName: "Lycée Alpha", otherSchoolsCount: 1, classroomName: null })
  for (const { public_id } of [school, other]) expect(ids(await page("teachers", { school: public_id }))).toEqual([teacher.id])
})

check("un élève de deux classes : une ligne, la classe principale, trouvé par l'une ou l'autre", async () => {
  const { school, classroom, student } = await setup()
  const club = await create("classrooms", { school_id: school.id, name: "Club Maths" })
  const one = await student()
  await joinClass(one.id, club.id, { primary: false })
  expect(sole((await page()).rows).classroomName).toBe("3ème A")
  for (const { public_id } of [club, classroom])
    expect(ids(await page("students", { school: school.public_id, classroom: public_id }))).toEqual([one.id])
})

check("un élève parti montre sa dernière classe, mais seul un lieu en cours filtre", async () => {
  const { school, student } = await setup()
  const gone = await student()
  await db().updateTable("classroom_students").set({ left_at: NOW }).where("student_id", "=", gone.id).execute()
  expect(sole((await page()).rows).classroomName).toBe("3ème A")
  expect(await page("students", { school: school.public_id })).toEqual({ rows: [], total: 0 })
})

check("le filtre par école, puis par classe quand l'école en a deux", async () => {
  const { school, classroom, student } = await setup()
  const second = await create("classrooms", { school_id: school.id, name: "4ème B" })
  const beta = await create("schools", { name: "Collège Beta" })
  const theirs = await create("classrooms", { school_id: beta.id, name: "6ème A" })
  const [a, b, c] = [await student(), await student({ classroomId: second.id }), await student({ classroomId: theirs.id })]
  expect(sorted(await page())).toEqual([a.id, b.id, c.id])
  expect(sorted(await page("students", { school: school.public_id }))).toEqual([a.id, b.id])
  for (const [place, room, user] of [
    [school, classroom, a],
    [school, second, b],
    [beta, theirs, c],
  ] as const)
    expect(ids(await page("students", { school: place.public_id, classroom: room.public_id }))).toEqual([user.id])
})

check("un jour actif est un fait du journal ou une présence avec des secondes ; une notification envoyée n'en est pas un", async () => {
  const { student } = await setup()
  const [a, b, c, d] = [await student(), await student(), await student(), await student()]
  await logEvent("lesson_read", { at: ago(4), user_id: a.id })
  await presence(b, ago(2), 60)
  await presence(c, ago(1), 0)
  await logEvent("push_sent", { at: ago(1), user_id: d.id })
  const read = async (user: { id: number }) => {
    const { lastActiveOn, activeDays30 } = await row(user)
    return [lastActiveOn, activeDays30]
  }
  expect([await read(a), await read(b), await read(c), await read(d)]).toEqual([
    [ago(4), 1],
    [ago(2), 1],
    [null, 0],
    [null, 0],
  ])
})

check("jours actifs sur 30 jours : jours distincts, journal et présence ensemble", async () => {
  const { student } = await setup()
  const a = await student()
  for (const days of [0, 1, 2, 30]) await logEvent("lesson_read", { at: ago(days), user_id: a.id })
  await logEvent("exercise_started", { at: TODAY, user_id: a.id })
  await presence(a, ago(1), 120)
  await presence(a, ago(10), 60)
  expect(await row(a)).toMatchObject({ activeDays30: 4, lastActiveOn: TODAY })
})

check("sans fait dans la fenêtre : le dernier jour des faits de l'élève, signalé au-delà de 90 jours", async () => {
  const { student } = await setup()
  for (const [days, beyond] of [
    [120, true],
    [80, false],
  ] as const) {
    const user = await student()
    await create("analytics_student_facts", { user_id: user.id, signed_up_on: ago(300), last_active_on: ago(days) })
    expect(await row(user)).toMatchObject({ lastActiveOn: ago(days), lastActiveBeyondWindow: beyond })
  }
})

check("seules les séances terminées comptent comme exercices", async () => {
  const { student } = await setup()
  const one = await student()
  for (const status of ["completed", "completed", "started"])
    await create("exercise_sessions", { student_id: one.id, status, score_percent: status === "completed" ? 50 : null })
  expect((await row(one)).exercisesCompleted).toBe(2)
  expect((await row(await student())).exercisesCompleted).toBe(0)
})

check("temps passé : sommes sur 7 et 30 jours, null pour tous tant que rien n'est mesuré", async () => {
  const { student } = await setup()
  const one = await student()
  expect(await row(one)).toMatchObject({ seconds7: null, seconds30: null })
  expect(await query.measuredSince()).toBeNull()
  for (const [days, seconds] of [
    [1, 600],
    [10, 1200],
    [40, 3000],
  ] as const)
    await presence(one, ago(days), seconds)
  expect(await row(one)).toMatchObject({ seconds7: 600, seconds30: 1800 })
  expect(await row(await student())).toMatchObject({ seconds7: 0, seconds30: 0 })
  expect(await query.measuredSince()).toBe(ago(40))
})

check("application : Android avant PWA avant rien, et son filtre", async () => {
  const { student } = await setup()
  const android = await student({ android_opened_at: NOW, app_opened_at: NOW })
  const pwa = await student({ app_opened_at: NOW })
  const none = await student()
  expect([(await row(android)).app, (await row(pwa)).app, (await row(none)).app]).toEqual(["android", "pwa", null])
  expect(sorted(await page("students", { app: "installed" }))).toEqual([android.id, pwa.id])
  expect(ids(await page("students", { app: "not_installed" }))).toEqual([none.id])
})

check("l'état de l'entretien et l'origine viennent avec la ligne", async () => {
  const { student } = await setup()
  const one = await student({ origin_source: "whatsapp", origin_campaign: "rentree" })
  const two = await student()
  await create("analytics_user_interviews", { user_id: one.id, contacted_at: NOW })
  await create("analytics_user_interviews", { user_id: two.id, contacted_at: NOW, interviewed_at: NOW })
  expect(await row(one)).toMatchObject({ interviewState: "contacted", originSource: "whatsapp", originCampaign: "rentree" })
  expect((await row(two)).interviewState).toBe("interviewed")
  expect((await row(await student())).interviewState).toBe("none")
})

check("segments : nouveau, actif, inactif, jamais actif, assidu", async () => {
  const { student } = await setup()
  const fresh = await student({ created: ago(3) })
  const never = await student({ created: ago(30) })
  await student()
  const [active, stale, middle, heavy] = [await student(), await student(), await student(), await student()]
  await logActiveDay(active.id, ago(6))
  await logActiveDay(stale.id, ago(14))
  await logActiveDay(middle.id, ago(10))
  await activeDays(heavy, 12)
  const expected = {
    new_7d: [fresh.id],
    active: [active.id, heavy.id],
    inactive_14d: [stale.id],
    never_active: [fresh.id, never.id],
    heavy: [heavy.id],
  } as const
  for (const segment of ["new_7d", "active", "inactive_14d", "never_active", "heavy"] as const)
    expect([segment, sorted(await page("students", { segment }))]).toEqual([segment, expected[segment]])
})

check("bornes : assidu dès 10 jours actifs, nouveau dans les 7 derniers jours", async () => {
  const { student } = await setup()
  await activeDays(await student(), 9)
  const ten = await student()
  await activeDays(ten, 10)
  const week = await student({ created: ago(7) })
  await student({ created: ago(8) })
  expect(ids(await page("students", { segment: "heavy" }))).toEqual([ten.id])
  expect(ids(await page("students", { segment: "new_7d" }))).toEqual([week.id])
})

check("51 élèves : deux pages de 50 et 1, le même total même au-delà ; une page tient en trois requêtes", async () => {
  const { student } = await setup()
  for (let n = 0; n < 51; n++) await student()
  const pages = [await page(), await page("students", {}, 2), await page("students", {}, 3)]
  expect(pages.map(({ rows, total }) => [rows.length, total])).toEqual([
    [50, 51],
    [1, 51],
    [0, 51],
  ])
  expect((await statementsOf(() => page())).length).toBeLessThanOrEqual(3)
})

check("filtres proposés : les écoles qui ont quelqu'un du rôle, les classes actives d'une école", async () => {
  const { school, classroom, student } = await setup()
  await create("schools", { name: "École vide" })
  await create("classrooms", { school_id: school.id, name: "Ancienne", status: "archived" })
  await student()
  await teacherIn((await create("schools", { name: "Collège Beta" })).id)
  expect(await query.schools({ role: "students" })).toEqual([{ publicId: school.public_id, name: "Lycée Alpha" }])
  expect((await query.schools({ role: "teachers" })).map((choice) => choice.name)).toEqual(["Collège Beta"])
  expect(await query.schools({ role: "school_admins" })).toEqual([])
  expect(await query.classrooms({ schoolPublicId: school.public_id })).toEqual([{ publicId: classroom.public_id, name: "3ème A" }])
  expect(await query.classrooms({ schoolPublicId: "NOPE" })).toEqual([])
})

check("à appeler : par raison, avec numéro, non interviewés, au plus perReason", async () => {
  const { student } = await setup()
  const heavy = await student()
  await activeDays(heavy, 12)
  const fresh = await student({ created: ago(2) })
  const dropped = await student()
  await logActiveDay(dropped.id, ago(20))
  const interviewed = await student({ created: ago(2) })
  await create("analytics_user_interviews", { user_id: interviewed.id, interviewed_at: NOW })
  await update("users", (await student({ created: ago(2) })).id, { contact: null })
  const picked = await query.callCandidates({ role: "students", today: TODAY })
  expect([picked.heavy, picked.new, picked.dropped].map((rows) => rows.map((usage) => usage.userId))).toEqual([
    [heavy.id],
    [fresh.id],
    [dropped.id],
  ])
  await student({ created: ago(1) })
  expect((await query.callCandidates({ role: "students", today: TODAY, perReason: 1 })).new).toHaveLength(1)
})

check("la fiche d'une personne : null si inconnue, anonymisée, de l'équipe ou d'identifiant invalide", async () => {
  const { student } = await setup()
  const one = await student()
  const gone = await student({ anonymized_at: NOW })
  const member = await create("users", { role: "team" })
  const find = (publicId: unknown) => query.find({ publicId, today: TODAY })
  expect((await find(one.public_id))?.userId).toBe(one.id)
  for (const publicId of [gone.public_id, member.public_id, "inconnu", "x".repeat(41), ["a"], null]) expect(await find(publicId)).toBeNull()
})

check("les actions récentes : la plus récente d'abord, sans active_day, au moins une et cent au plus", async () => {
  for (let n = 0; n < 3; n++) await logEvent("lesson_read", { at: ago(n + 1), user_id: 7 })
  await logActiveDay(7, TODAY)
  await logEvent("exercise_started", { at: ago(1), user_id: 7 })
  await logEvent("lesson_read", { at: TODAY, user_id: 8 })
  const events = await query.recentEvents({ userId: 7 })
  expect(events.map((event) => event.name)).toEqual(["exercise_started", "lesson_read", "lesson_read", "lesson_read"])
  expect(events[0]?.occurredAt).toEqual(new Date(`${ago(1)}T12:00:00Z`))
  expect(await query.recentEvents({ userId: 7, limit: 0 })).toHaveLength(1)
})
