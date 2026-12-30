import { type AnalyticsUserInterviewsTable, db, type UsersTable } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { ReadCockpitPolicy } from "@lnclass/domain/analytics/policies/read-cockpit-policy"
import { BuildCallList } from "@lnclass/domain/analytics/use-cases/build-call-list"
import { addDays, type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"
import { failure } from "@lnclass/domain/shared/result"
import type { Insertable } from "kysely"
import pg from "pg"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { UserModel, UsersModel } from "#contracts/teams/cockpit/users.ts"
import users from "#server/api/teams/cockpit/users.routes.ts"
import { UserUsageReadRepository } from "#server/infrastructure/analytics/repositories/user-usage-read-repository.ts"
import { joinClass, logActiveDay, statementsOf } from "../../../../analytics/queries/support.ts"
import { logEvent } from "../../../../analytics/repositories/journal.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../../support/index.ts"
import { range, read } from "./support.ts"

withDatabase()
testApp(users)

const PATH = "/api/teams/dashboard/users"
const TODAY = "2026-12-10"
const NOW = new Date("2026-12-10T10:00:00Z")
const HOUR = 3_600_000
const ago = (days: number): CalendarDate => addDays(TODAY, -days)
const boom = () => new pg.DatabaseError("boom", 4, "error")

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOW }))
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const check = (title: string, body: () => Promise<void>) => it(title, inRollback(body))
type Listed = Extract<UsersModel, { failed: false }>
type Sheet = Extract<UserModel, { failed: false }>
const open = (query = "") => read<Listed>(`${PATH}${query}`)
const names = ({ list }: Listed) => list.rows.map(({ firstName }) => firstName).sort()

type Given = { classroomId?: number; created?: CalendarDate } & Partial<Insertable<UsersTable>>
async function setup() {
  const school = await create("schools", { name: "Lycée Alpha" })
  const classroom = await create("classrooms", { school_id: school.id, name: "3ème A" })
  const student = async ({ classroomId = classroom.id, created = ago(200), ...given }: Given = {}) => {
    const user = await create("users", { created_at: new Date(startOfDay(created).getTime() + 8 * HOUR), ...given })
    await joinClass(user.id, classroomId)
    return user
  }
  return { school, classroom, student }
}
const presence = (user_id: number, day: CalendarDate, seconds: number) =>
  create("analytics_daily_presences", { user_id, day, seconds, last_beat_at: NOW })

check("l'équipe seule, pour la liste et pour la fiche : 404 pour les autres comptes, la connexion pour un visiteur", async () => {
  const { student } = await setup()
  const { public_id } = await student()
  for (const path of [PATH, `${PATH}/${public_id}`] as const)
    await expectRights(`GET ${path as `/${string}`}`, { visitor: 401, student: 404, teacher: 404, school_admin: 404, team: 200 })
})

check("la liste des élèves, avec leur numéro et leur place, sans identifiant interne", async () => {
  const { student } = await setup()
  const one = await student({ first_name: "Awa", last_name: "Koné", contact: "0701020304" })
  await logActiveDay(one.id, ago(1))
  const model = await open()
  expect(model).toMatchObject({ role: "students", today: TODAY, list: { total: 1, page: 1, pages: 1 } })
  expect(model.list.rows).toEqual([
    expect.objectContaining({
      publicId: one.public_id,
      contact: "0701020304",
      schoolName: "Lycée Alpha",
      classroomName: "3ème A",
      lastActiveOn: ago(1),
      interviewState: "none",
    }),
  ])
  expect(JSON.stringify(model)).not.toMatch(/"(id|userId)":/)
})

check("chaque ligne porte les chiffres de sa personne, pas ceux de la suivante", async () => {
  const { student } = await setup()
  await student({ first_name: "Zoé", last_name: "Diaby", created: "2026-06-15" })
  const awa = await student({ first_name: "Awa", origin_source: "whatsapp", created: "2026-12-01" })
  for (const _ of range(0, 3))
    await create("exercise_sessions", { student_id: awa.id, status: "completed", completed_at: NOW, score_percent: 80 })
  await create("exercise_sessions", { student_id: awa.id, status: "started" })
  await logActiveDay(awa.id, ago(3))
  await logActiveDay(awa.id, ago(20))
  await presence(awa.id, ago(1), 1800)
  await presence(awa.id, ago(10), 3600)
  const { rows } = (await open()).list
  const row = (name: string) => rows.find(({ firstName }) => firstName === name)
  expect(row("Awa")).toMatchObject({
    signedUpOn: "2026-12-01",
    exercisesCompleted: 3,
    seconds7: 1800,
    seconds30: 5400,
    originSource: "whatsapp",
  })
  expect(row("Awa")?.activeDays30).toBeGreaterThanOrEqual(2)
  expect(row("Zoé")).toMatchObject({
    signedUpOn: "2026-06-15",
    activeDays30: 0,
    exercisesCompleted: 0,
    seconds7: 0,
    seconds30: 0,
    originSource: null,
  })
})

check("les enseignants et les directions ; un enseignant de deux établissements n'a qu'une ligne", async () => {
  const { school } = await setup()
  const teacher = await create("users", { role: "teacher", first_name: "Moussa" })
  await create("teacher_schools", { teacher_id: teacher.id, school_id: school.id, primary: true })
  await create("teacher_schools", { teacher_id: teacher.id, school_id: (await create("schools")).id, primary: false })
  await signInAs("school_admin", { first_name: "Fatou" }, { schoolId: school.id })
  const teachers = await open("?role=teachers")
  expect(teachers.role).toBe("teachers")
  expect(teachers.list.rows).toEqual([expect.objectContaining({ schoolName: "Lycée Alpha", otherSchoolsCount: 1 })])
  expect(names(await open("?role=school_admins"))).toEqual(["Fatou"])
})

check("ni compte anonymisé ni membre de l'équipe", async () => {
  const { student } = await setup()
  await student({ anonymized_at: NOW })
  expect((await open()).list).toMatchObject({ total: 0, rows: [] })
})

check("les filtres : établissement, classe, segment et application", async () => {
  const { school, classroom, student } = await setup()
  const other = await create("classrooms", { school_id: (await create("schools", { name: "Collège Beta" })).id, name: "6ème A" })
  const second = await create("classrooms", { school_id: school.id, name: "4ème B" })
  await student({ first_name: "Mine", app_opened_at: NOW })
  await student({ first_name: "Theirs", classroomId: other.id })
  await student({ first_name: "Other", classroomId: second.id })

  const all = await open()
  expect(all.list.schools.map(({ name }) => name).sort()).toEqual(["Collège Beta", "Lycée Alpha"])
  expect(all.list.classrooms).toEqual([])
  const inSchool = await open(`?school=${school.public_id}`)
  expect(names(inSchool)).toEqual(["Mine", "Other"])
  expect(inSchool.list.classrooms.map(({ name }) => name).sort()).toEqual(["3ème A", "4ème B"])
  expect(names(await open(`?school=${school.public_id}&classroom=${classroom.public_id}&app=installed`))).toEqual(["Mine"])
  expect(names(await open(`?school=${school.public_id}&classroom=${second.public_id}`))).toEqual(["Other"])
  expect(names(await open("?app=not_installed"))).toEqual(["Other", "Theirs"])
  expect(await open("?segment=heavy")).toMatchObject({ filters: { segment: "heavy" }, list: { rows: [] } })
})

check("des paramètres forgés ne changent rien et ne cassent rien", async () => {
  const { school, student } = await setup()
  await student()
  for (const query of [
    "role=team",
    "role[]=x",
    "role[a]=1",
    "segment=drop%20table",
    "segment[]=heavy",
    "app=x",
    "app[a]=1",
    "school=NOPE",
    "school[]=a",
    "classroom=NOPE",
    `school=${school.public_id}&classroom[a]=1`,
    "page=-3",
    "page=abc",
    "page[]=2",
    "page=99999999999999999999",
  ]) {
    const { role, list } = await open(`?${query}`)
    expect([role, list.rows.length, list.page], query).toEqual(["students", 1, 1])
  }
})

check("50 personnes par page ; au-delà de la dernière page, la dernière", async () => {
  const { school, student } = await setup()
  for (const _ of range(0, 51)) await student()
  expect((await open()).list).toMatchObject({ total: 51, page: 1, pages: 2, rows: { length: 50 } })
  expect(await open(`?page=2&school=${school.public_id}`)).toMatchObject({
    filters: { school: school.public_id },
    list: { page: 2, rows: { length: 1 } },
  })
})

check("dix personnes à appeler, les mêmes toute la semaine ; personne, une liste vide", async () => {
  const { student } = await setup()
  expect((await open()).callList).toEqual({ weekMonday: "2026-12-07", entries: [] })
  for (const _ of range(0, 3)) await student({ created: ago(2) })
  expect((await open()).callList.entries).toHaveLength(3)
  for (const _ of range(0, 9)) await student({ created: ago(2) })
  const first = (await open()).callList.entries
  expect(first).toHaveLength(10)
  expect(first.every(({ reason }) => reason === "new")).toBe(true)
  // Le numéro n'est pas montré dans cette carte : il n'y voyage pas.
  expect(Object.keys(first[0] ?? {})).not.toContain("contact")
  expect((await open()).callList.entries).toEqual(first)
})

check("le temps passé : non mesuré vaut null, mesuré donne sa date de départ", async () => {
  const { student } = await setup()
  const one = await student()
  expect((await open()).list).toMatchObject({ measuredSince: null, rows: [{ seconds7: null }] })
  await presence(one.id, ago(1), 2700)
  expect((await open()).list).toMatchObject({ measuredSince: "2026-12-09", rows: [{ seconds7: 2700 }] })
})

check("une liste illisible répond 500 avec les filtres demandés", async () => {
  vi.spyOn(UserUsageReadRepository.prototype, "page").mockRejectedValue(boom())
  expect(await read<UsersModel>(`${PATH}?role=teachers&segment=heavy`, 500)).toEqual({
    askedWeek: null,
    today: TODAY,
    role: "teachers",
    filters: { school: null, classroom: null, segment: "heavy", app: null },
    failed: true,
    list: null,
  })
})

check("une carte d'appel illisible répond 500 et garde la liste pour les filtres", async () => {
  await (await setup()).student()
  vi.spyOn(UserUsageReadRepository.prototype, "callCandidates").mockRejectedValue(boom())
  expect(await read<UsersModel>(PATH, 500)).toMatchObject({ failed: true, list: { total: 1 } })
})

check("une carte d'appel refusée est une page introuvable", async () => {
  vi.spyOn(BuildCallList.prototype, "call").mockResolvedValue(failure("forbidden"))
  await read(PATH, 404)
})

check("un refus de la policy est une page introuvable, sans rien lire", async () => {
  const page = vi.spyOn(UserUsageReadRepository.prototype, "page")
  vi.spyOn(ReadCockpitPolicy.prototype, "call").mockReturnValue(failure("forbidden"))
  await read(PATH, 404)
  expect(page).not.toHaveBeenCalled()
})

check("une page fait 12 requêtes au plus", async () => {
  const { student } = await setup()
  for (const _ of range(0, 5)) await student({ created: ago(2) })
  const member = await signInAs("team")
  const statements = await statementsOf(() => member.get(PATH))
  expect(statements.length, statements.join("\n")).toBeLessThanOrEqual(12)
})

const sheet = (publicId: string, status = 200) => read<Sheet>(`${PATH}/${publicId}`, status)
const follow = (user_id: number, given: Partial<Insertable<AnalyticsUserInterviewsTable>>) =>
  db()
    .insertInto("analytics_user_interviews")
    .values({ user_id, created_at: NOW, updated_at: NOW, ...given })
    .execute()

check("la fiche : les chiffres, le contact, le suivi, et le prénom de l'équipier qui la lit", async () => {
  const { student } = await setup()
  const one = await student({ first_name: "Awa", last_name: "Koné", contact: "0701020304", origin_source: "whatsapp" })
  await logActiveDay(one.id, TODAY)
  await presence(one.id, TODAY, 1800)
  await presence(one.id, ago(10), 3600)
  const reply = await (await signInAs("team", { first_name: "Fatou" })).get<Sheet>(`${PATH}/${one.public_id}`)
  expect(reply.json).toMatchObject({
    failed: false,
    usage: {
      publicId: one.public_id,
      role: "student",
      contact: "0701020304",
      classroomName: "3ème A",
      lastActiveOn: TODAY,
      seconds7: 1800,
      seconds30: 5400,
      originSource: "whatsapp",
    },
    interview: null,
    editorName: null,
    viewerName: "Fatou",
    events: [],
  })
  expect(reply.text).not.toMatch(/"(id|userId)":/)
})

check("la fiche sans numéro", async () => {
  const { student } = await setup()
  expect((await sheet((await student({ contact: null })).public_id)).usage.contact).toBeNull()
})

check("30 actions au plus, la dernière d'abord, sans propriété du journal ni jour actif", async () => {
  const { student } = await setup()
  const { id, public_id } = await student()
  for (const n of range(0, 35))
    await logEvent("exercise_completed", {
      at: new Date(NOW.getTime() - (n + 1) * HOUR),
      user_id: id,
      properties: { exercise_id: 987_650 + n, score: 17 },
    })
  await logActiveDay(id, TODAY)
  await logEvent("push_sent", { at: new Date(NOW.getTime() - 60_000), user_id: id, properties: { motive: "streak" } })
  const { events } = await sheet(public_id)
  expect(events).toHaveLength(30)
  expect(events.slice(0, 2).map(({ key }) => key)).toEqual(["push_sent", "exercise_completed"])
  expect(events.map(({ at }) => at)).toEqual(
    events
      .map(({ at }) => at)
      .sort()
      .reverse(),
  )
  expect(JSON.stringify(events)).not.toMatch(/98765|streak|active_day/)
})

check("l'état du suivi et son auteur", async () => {
  const { student } = await setup()
  const { id, public_id } = await student()
  const author = await create("users", { role: "team", first_name: "Fatou" })
  await follow(id, { contacted_at: NOW, interviewed_at: NOW, notes: "Très motivée", updated_by_id: author.id })
  const at = NOW.toISOString()
  expect(await sheet(public_id)).toMatchObject({
    interview: { state: "interviewed", notes: "Très motivée", contactedAt: at, interviewedAt: at, updatedAt: at },
    editorName: "Fatou",
  })
})

check("une personne inconnue, anonymisée ou de l'équipe est une page introuvable", async () => {
  const gone = await create("users", { anonymized_at: NOW })
  const member = await create("users", { role: "team" })
  for (const id of ["nope", gone.public_id, member.public_id, "x".repeat(200)]) await sheet(id, 404)
})

check("une fiche illisible répond 500", async () => {
  const { student } = await setup()
  const { public_id } = await student()
  vi.spyOn(UserUsageReadRepository.prototype, "find").mockRejectedValue(boom())
  expect(await read<UserModel>(`${PATH}/${public_id}`, 500)).toEqual({ askedWeek: null, today: TODAY, failed: true })
})
