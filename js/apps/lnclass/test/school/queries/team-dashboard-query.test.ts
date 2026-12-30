import { db } from "@lnclass/db"
import { ReportingPeriod } from "@lnclass/domain/school/entities/reporting-period"
import { startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { beforeEach, describe, expect, it } from "vitest"
import { TeamDashboardQuery } from "#server/infrastructure/school/queries/team-dashboard-query.ts"
import { type Cache, databaseCache, nullCache } from "#server/infrastructure/shared/cache.ts"
import * as support from "./support.ts"
import {
  assignment,
  attach,
  countQueries,
  create,
  currentYear,
  database,
  daysAgo,
  done,
  drena,
  HOUR,
  hoursAgo,
  type Id,
  inRollback,
  join,
  leave,
  level,
  medal,
  school,
  statementsOf,
  student,
  teacher,
  travelTo,
} from "./support.ts"

database()

const period = (key: string) => ReportingPeriod.parse(key, { today: toCalendarDate(new Date()) })
const since = (key = "7d") => startOfDay(period(key).since)
type Reading = { of?: string | null; cache?: Cache }
const dashboard = (key = "7d", { of = null, cache = databaseCache }: Reading = {}) =>
  new TeamDashboardQuery({ cache }).call({ period: period(key), drenaPublicId: of })
type Board = Awaited<ReturnType<typeof dashboard>>
const flow = (board: Board) => [board.signupsCount, board.activeStudentsCount, board.completedSessionsCount, board.assignmentsCount]

const team = (attributes: Parameters<typeof student>[0] = {}) =>
  create("users", {
    created_at: new Date(),
    app_opened_at: attributes.app_opened_at ?? null,
    android_opened_at: attributes.android_opened_at ?? null,
    role: "team",
  })
const classroomOf = (of: Id, attributes: Parameters<typeof support.classroom>[0] = {}) =>
  support.classroom({ school_id: of.id, ...attributes })
/** Une classe d'un établissement neuf de la DRENA. */
const classroomIn = async (of: Id) => classroomOf(await school({ drena_id: of.id }))
/** Un contenu a un auteur : ici de l'équipe, créé il y a longtemps, pour ne compter ni comme élève ni comme inscrit de la période. */
async function content(on?: Id) {
  const { id: author_id } = await create("users", { role: "team", created_at: daysAgo(365) })
  const { id: course_id } = await create("courses", { author_id, level_id: (on ?? (await level())).id })
  let position = 0
  return () => create("exercises", { author_id, course_id, position: ++position })
}
const NO_MEDAL = { bronze: 0, silver: 0, gold: 0, diamond: 0 }

describe("TeamDashboardQuery", () => {
  it(
    "une base vide : zéro partout, rien de listé",
    inRollback(async () => {
      // Les données de référence de la base de test n'ont ni compte, ni établissement, ni niveau.
      expect(await dashboard()).toEqual({
        period: period("7d"),
        schoolYear: currentYear(),
        drena: null,
        accounts: { students: 0, teachers: 0, team: 0 },
        signupsCount: 0,
        activeStudentsCount: 0,
        completedSessionsCount: 0,
        assignmentsCount: 0,
        medals: NO_MEDAL,
        appOpeners: { students: 0, teachers: 0, androidStudents: 0, androidTeachers: 0 },
        schools: { active: 0, withClassroom: 0, withTeacher: 0, withStudent: 0 },
        classroomsCount: 0,
        levels: [],
        placedStudentsCount: 0,
        unplacedStudentsCount: 0,
        drenas: [],
        schoolRows: null,
        recentSignups: [],
      })
    }),
  )

  it(
    "les comptes par rôle, sans les anonymisés",
    inRollback(async () => {
      for (const anonymized_at of [null, null, new Date()]) await student({ anonymized_at })
      await teacher()
      await team()
      await create("users", { role: "school_admin" })
      expect((await dashboard()).accounts).toEqual({ students: 2, teachers: 1, team: 1 })
    }),
  )

  it(
    "les flux suivent la période : inscrits, élèves actifs, exercices terminés, devoirs",
    inRollback(async () => {
      const exercise = await content()
      const room = await support.classroom()
      const recent = await student({ classroom: room, created_at: daysAgo(3) })
      const older = await student({ classroom: room, created_at: daysAgo(20) })
      await student({ created_at: daysAgo(60) })
      await student({ created_at: daysAgo(1), anonymized_at: new Date() })
      await support.session(recent, await exercise(), { started_at: daysAgo(2) })
      for (const [one, at] of [
        [recent, daysAgo(1)],
        [recent, since()],
        [older, daysAgo(20)],
      ] as const)
        await done(one, await exercise(), 80, { started_at: at, completed_at: at })
      const by = await teacher({ school: { id: room.school_id }, classrooms: [room], created_at: daysAgo(40) })
      for (const [days, status] of [
        [2, "active"],
        [20, "archived"],
      ] as const)
        await assignment(room, { assigned_by_id: by.id, assignable_id: (await exercise()).id, assigned_at: daysAgo(days), status })
      expect(flow(await dashboard("7d"))).toEqual([1, 1, 2, 1])
      expect(flow(await dashboard("30d"))).toEqual([2, 2, 3, 2])
    }),
  )

  it(
    "les médailles suivent la période, à leur palier du moment, sans les anonymisés",
    inRollback(async () => {
      const exercise = await content()
      const award = async (to: Id, tier: string, days: number) => medal(await done(to, await exercise()), tier, daysAgo(days))
      const one = await student()
      const { id } = await award(one, "silver", 20)
      await award(one, "silver", 20)
      await award(await student(), "bronze", 1)
      await award(await student({ anonymized_at: new Date() }), "diamond", 1)
      // Relevée sur le même exercice, elle compte une fois, à son nouveau palier.
      await support.update("exercise_badges", id, { level: "gold", awarded_at: daysAgo(2) })
      expect((await dashboard("7d")).medals).toEqual({ ...NO_MEDAL, bronze: 1, gold: 1 })
      expect((await dashboard("30d")).medals).toEqual({ ...NO_MEDAL, bronze: 1, silver: 1, gold: 1 })
    }),
  )

  it(
    "une session commencée le premier jour à minuit est dans la période ; la veille, non",
    inRollback(async () => {
      const exercise = await content()
      for (const seconds of [0, 1])
        await support.session(await student(), await exercise(), { started_at: new Date(since().getTime() - seconds * 1000) })
      expect((await dashboard()).activeStudentsCount).toBe(1)
    }),
  )

  it(
    "l'année scolaire part du 1er septembre",
    inRollback(async () => {
      await student({ created_at: new Date(since("year").getTime() + HOUR) })
      await student({ created_at: new Date(since("year").getTime() - HOUR) })
      expect((await dashboard("year")).signupsCount).toBe(1)
    }),
  )

  it(
    "couverture : établissements actifs, classes actives de l'année, enseignants non anonymisés, élèves placés",
    inRollback(async () => {
      const [full, taught, empty] = [await school(), await school(), await school()]
      await teacher({ school: full })
      await student({ classroom: await classroomOf(full) })
      await teacher({ school: taught, anonymized_at: new Date() })
      await teacher({ school: taught })
      await classroomOf(empty, { status: "archived" })
      await classroomOf(empty, { school_year: "2020-2021" })
      await classroomOf(await school({ status: "inactive" }))
      const board = await dashboard()
      expect(board.schools).toEqual({ active: 3, withClassroom: 1, withTeacher: 2, withStudent: 1 })
      expect(board.classroomsCount).toBe(2)
    }),
  )

  it(
    "un élève parti, ou d'une classe archivée, n'est pas placé",
    inRollback(async () => {
      const room = await support.classroom()
      await leave(await student({ classroom: room }))
      await student({ classroom: await support.classroom({ status: "archived" }) })
      await student({ classroom: room })
      expect(await dashboard()).toMatchObject({
        placedStudentsCount: 1,
        unplacedStudentsCount: 2,
        schools: { active: 2, withClassroom: 1, withTeacher: 0, withStudent: 1 },
      })
    }),
  )

  it(
    "TR-12 : les élèves par niveau, par position, avec leur part des élèves placés",
    inRollback(async () => {
      const [tle, sixth] = [await level("Tle", 7), await level("6ème", 1)]
      await level("3ème", 4)
      const placed = async (on: Id, attributes: Parameters<typeof support.classroom>[0] = {}, user: { anonymized_at?: Date } = {}) =>
        student({ classroom: await support.classroom({ level_id: on.id, ...attributes }), ...user })
      for (const on of [tle, tle, tle, sixth]) await placed(on)
      await student()
      await placed(tle, { status: "archived" })
      await placed(tle, {}, { anonymized_at: new Date() })
      expect(await dashboard()).toMatchObject({
        placedStudentsCount: 4,
        unplacedStudentsCount: 2,
        levels: [
          { slug: "6eme", name: "6ème", studentsCount: 1, percent: 25 },
          { slug: "3eme", name: "3ème", studentsCount: 0, percent: 0 },
          { slug: "tle", name: "Tle", studentsCount: 3, percent: 75 },
        ],
      })
    }),
  )

  it(
    "par DRENA : établissements actifs, classes, enseignants, élèves, élèves actifs ; par élèves, puis par nom",
    inRollback(async () => {
      const exercise = await content()
      const [bouake, abidjan] = [await drena("Bouaké"), await drena("Abidjan 1")]
      await drena("Agboville")
      const works = async (one: Id, days: number) => support.session(one, await exercise(), { started_at: daysAgo(days) })
      const [there, here] = [await school({ drena_id: bouake.id }), await school({ drena_id: abidjan.id })]
      await school({ drena_id: abidjan.id, status: "draft" })
      const [hereRoom, thereRoom] = [await classroomOf(here), await classroomOf(there)]
      await classroomOf(there)
      for (const of of [here, there, there]) await teacher({ school: of })
      const worker = await student({ classroom: hereRoom })
      await student({ classroom: hereRoom })
      await works(worker, 1)
      await works(worker, 2)
      await student({ classroom: thereRoom })
      await works(await student({ classroom: thereRoom }), 20)
      const rows = (board: Board) =>
        board.drenas.map((row) => [
          row.name,
          row.schoolsCount,
          row.classroomsCount,
          row.teachersCount,
          row.studentsCount,
          row.activeStudentsCount,
        ])
      const week = await dashboard()
      expect(week.drenas[0]?.publicId).toBe(abidjan.public_id)
      expect(rows(week)).toEqual([
        ["Abidjan 1", 1, 1, 1, 2, 1],
        ["Bouaké", 1, 2, 2, 2, 0],
        ["Agboville", 0, 0, 0, 0, 0],
      ])
      expect(rows(await dashboard("30d"))[1]).toEqual(["Bouaké", 1, 2, 2, 2, 1])
    }),
  )

  it(
    "le filtre DRENA réduit chaque chiffre à son territoire, sans l'équipe",
    inRollback(async () => {
      const tle = await level("Tle", 7)
      const exercise = await content(tle)
      const territory = async (name: string) => {
        const of = await drena(name)
        const room = await classroomOf(await school({ drena_id: of.id }), { level_id: tle.id })
        const by = await teacher({ classrooms: [room] })
        await medal(await done(await student({ classroom: room }), await exercise()), name === "Bouaké" ? "bronze" : "gold")
        await assignment(room, { assigned_by_id: by.id, assignable_id: (await exercise()).id, assigned_at: daysAgo(1) })
        return of
      }
      const [here, there] = [await territory("Abidjan 1"), await territory("Bouaké")]
      await student()
      await team()
      const board = await dashboard("7d", { of: here.public_id })
      expect(flow(board)).toEqual([2, 1, 1, 1])
      expect(board).toMatchObject({
        drena: { publicId: here.public_id, name: "Abidjan 1" },
        accounts: { students: 1, teachers: 1, team: null },
        medals: { ...NO_MEDAL, gold: 1 },
        schools: { active: 1, withClassroom: 1, withTeacher: 1, withStudent: 1 },
        classroomsCount: 1,
        levels: [{ slug: "tle", studentsCount: 1 }],
        unplacedStudentsCount: null,
        drenas: [{ name: "Abidjan 1" }],
      })
      expect(board.drenas).toHaveLength(1)
      expect(board.recentSignups.map(({ role }) => role)).toEqual(["student", "teacher"])
      expect((await dashboard("7d", { of: there.public_id })).recentSignups).toHaveLength(2)
    }),
  )

  it(
    "sous un filtre, l'enseignant de deux établissements est un compte ; chaque établissement le compte (ME-23)",
    inRollback(async () => {
      const of = await drena()
      const [first, second] = [await school({ drena_id: of.id }), await school({ drena_id: of.id })]
      await attach(await teacher({ school: first }), second)
      const board = await dashboard("7d", { of: of.public_id })
      expect(board.accounts.teachers).toBe(1)
      expect(board.schoolRows?.map(({ teachersCount }) => teachersCount)).toEqual([1, 1])
    }),
  )

  it(
    "une DRENA inconnue donne la vue nationale",
    inRollback(async () => {
      await drena()
      await team()
      const board = await dashboard("7d", { of: "inconnue" })
      expect([board.drena, board.accounts.team, board.drenas.length]).toEqual([null, 1, 1])
    }),
  )
})

describe("TeamDashboardQuery, app installée", () => {
  const openers = (students: number, teachers: number, androidStudents: number, androidTeachers: number) => ({
    students,
    teachers,
    androidStudents,
    androidTeachers,
  })

  it(
    "CA-11 : les élèves et enseignants qui ont ouvert l'app dans la période, jamais les anonymisés ni l'équipe",
    inRollback(async () => {
      const before = new Date(since().getTime() - 1000)
      for (const app_opened_at of [daysAgo(1), daysAgo(1), daysAgo(1), since(), before, null]) await student({ app_opened_at })
      await student({ app_opened_at: daysAgo(2), anonymized_at: new Date() })
      await teacher({ app_opened_at: daysAgo(3) })
      await team({ app_opened_at: hoursAgo(1) })
      expect((await dashboard()).appOpeners).toEqual(openers(4, 1, 0, 0))
      expect((await dashboard("30d")).appOpeners).toEqual(openers(5, 1, 0, 0))
    }),
  )

  it(
    "CA-6 et CA-T5 : la part Android, comprise dans l'app installée ; un compte ouvert des deux côtés compte une fois",
    inRollback(async () => {
      const before = new Date(since().getTime() - 1000)
      for (const add of [student, teacher]) {
        await add({ android_opened_at: daysAgo(1) })
        await add({ android_opened_at: since(), app_opened_at: daysAgo(2) })
        await add({ android_opened_at: before })
        await add({ android_opened_at: daysAgo(1), anonymized_at: new Date() })
        await add({ app_opened_at: daysAgo(1), android_opened_at: daysAgo(20) })
      }
      await student({ android_opened_at: daysAgo(1) })
      await team({ android_opened_at: hoursAgo(1) })
      expect((await dashboard()).appOpeners).toEqual(openers(4, 3, 3, 2))
      expect((await dashboard("30d")).appOpeners).toEqual(openers(5, 4, 5, 4))
    }),
  )

  it(
    "sous un filtre DRENA : les élèves placés et les enseignants rattachés du territoire",
    inRollback(async () => {
      const [here, there] = [await drena("Abidjan 1"), await drena("Bouaké")]
      const [app, android] = [{ app_opened_at: daysAgo(1) }, { android_opened_at: daysAgo(1) }]
      for (const of of [here, there]) {
        const room = await classroomIn(of)
        await student({ classroom: room, ...app })
        await teacher({ classrooms: [room], ...app })
      }
      await student(app)
      await student({ classroom: await classroomIn(here), ...android })
      await student(android)
      await teacher({ school: await school({ drena_id: here.id }), ...android })
      await teacher({ school: null, ...android })
      expect((await dashboard("7d", { of: here.public_id })).appOpeners).toEqual(openers(2, 2, 1, 1))
      expect((await dashboard()).appOpeners).toEqual(openers(5, 4, 2, 2))
    }),
  )
})

describe("TeamDashboardQuery, élèves placés et inscrits", () => {
  it(
    "le total, les niveaux, les lignes DRENA et le filtre lisent les mêmes élèves placés",
    inRollback(async () => {
      const [first, second] = [await level("6ème", 1), await level("5ème", 2)]
      const exercise = await content(first)
      const [here, there] = [await drena("Abidjan 1"), await drena("Bouaké")]
      const [hereSchool, thereSchool] = [await school({ drena_id: here.id }), await school({ drena_id: there.id })]
      const on = { level_id: first.id }
      const [firstRoom, secondRoom] = [await classroomOf(hereSchool, on), await classroomOf(hereSchool, { level_id: second.id })]
      const thereRoom = await classroomOf(thereSchool, { level_id: second.id })
      const works = async (one: Id, days: number) => {
        await support.session(one, await exercise(), { started_at: daysAgo(days) })
        return one
      }
      await works(await student({ classroom: firstRoom }), 1)
      await works(await student({ classroom: secondRoom }), 40)
      await join(await works(await student({ classroom: firstRoom }), 2), thereRoom, { primary: false })
      await join(await student(), firstRoom, { primary: false })
      await student({ classroom: await classroomOf(hereSchool, { ...on, status: "archived" }) })
      await student({ classroom: await classroomOf(hereSchool, { ...on, school_year: "2020-2021" }) })
      await works(await student({ classroom: firstRoom, anonymized_at: new Date() }), 1)
      await leave(await student({ classroom: firstRoom }))
      await works(await student({ classroom: thereRoom }), 3)
      await works(await student(), 1)

      const read = (board: Board) => ({
        placed: [board.placedStudentsCount, board.unplacedStudentsCount, board.activeStudentsCount],
        levels: board.levels.map(({ studentsCount }) => studentsCount),
        drenas: board.drenas.map((row) => [row.name, row.studentsCount, row.activeStudentsCount]),
      })
      expect(read(await dashboard())).toEqual({
        placed: [4, 5, 4],
        levels: [2, 2],
        drenas: [
          ["Abidjan 1", 3, 2],
          ["Bouaké", 1, 1],
        ],
      })
      const filtered = await dashboard("7d", { of: here.public_id })
      expect(read(filtered)).toEqual({ placed: [3, null, 2], levels: [2, 1], drenas: [["Abidjan 1", 3, 2]] })
      expect(filtered.accounts.students).toBe(3)
      expect(read(await dashboard("7d", { of: there.public_id })).drenas).toEqual([["Bouaké", 1, 1]])
    }),
  )

  it(
    "les dix derniers inscrits, avec rôle, établissement et date ; le contact est masqué",
    inRollback(async () => {
      const here = await school({ name: "Lycée Classique d'Abidjan" })
      const room = await classroomOf(here)
      for (let index = 0; index < 10; index++) await student({ created_at: daysAgo(20 + index) })
      const yao = await teacher({ school: here, created_at: daysAgo(2) })
      const names = { first_name: "Aya", last_name: "Kouassi", contact: "0102030445" }
      const aya = await student({ classroom: room, ...names, created_at: daysAgo(1) })
      await create("users", { role: "team", created_at: daysAgo(3) })
      await student({ created_at: hoursAgo(1), anonymized_at: new Date() })
      const { recentSignups } = await dashboard()
      expect(recentSignups).toHaveLength(10)
      expect(recentSignups[0]).toEqual({
        publicId: aya.public_id,
        displayName: "Aya Kouassi",
        role: "student",
        schoolName: "Lycée Classique d'Abidjan",
        contact: "01 •• •• •• 45",
        createdAt: aya.created_at,
      })
      expect(recentSignups.slice(1, 3)).toMatchObject([
        { publicId: yao.public_id, role: "teacher", schoolName: "Lycée Classique d'Abidjan" },
        { role: "team", schoolName: null },
      ])
      expect(recentSignups.at(-1)?.schoolName).toBeNull()
      expect(recentSignups.filter(({ contact }) => /\d{3}/.test(contact ?? ""))).toEqual([])
    }),
  )
})

// ADR-0062, amendement du 2026-09-29 : les chiffres de l'année sont gardés 5 minutes, par année, début de période et DRENA ; les derniers
// inscrits restent en direct ; 7 et 30 jours ne sont jamais gardés.
describe("TeamDashboardQuery, cache de la vue année", () => {
  const NOON = new Date("2026-10-15T12:00:00Z")
  const later = (seconds: number) => travelTo(new Date(NOON.getTime() + seconds * 1000))
  beforeEach(() => travelTo(NOON))

  /** Une session terminée et la médaille qu'elle donne. */
  async function yearSessions() {
    const exercise = await content()
    return async (one: Id, tier: string) => medal(await done(one, await exercise(), 80, { completed_at: hoursAgo(1) }), tier)
  }
  const placed = async (of?: Id) => student({ classroom: of ? await classroomIn(of) : await support.classroom() })

  it(
    "les mêmes chiffres sans cache, à froid et à chaud ; la relecture ne lit que les derniers inscrits",
    inRollback(async () => {
      await (await yearSessions())(await placed(), "gold")
      const live = await dashboard("year", { cache: nullCache })
      expect(live.completedSessionsCount).toBe(1)
      const cold = await statementsOf(async () => expect(await dashboard("year")).toEqual(live))
      const warm = await statementsOf(async () => expect(await dashboard("year")).toEqual(live))
      expect(cold.some((sql) => sql.includes("exercise_sessions"))).toBe(true)
      expect(warm.filter((sql) => /exercise_sessions|classroom_assignments|group by/i.test(sql))).toEqual([])
      expect(warm.length).toBeLessThanOrEqual(3)
    }),
  )

  it(
    "chiffres en retard de 5 minutes au plus, derniers inscrits jamais",
    inRollback(async () => {
      const works = await yearSessions()
      const one = await placed()
      const read = async () => {
        const { completedSessionsCount, medals, recentSignups } = await dashboard("year")
        return { figures: [completedSessionsCount, medals.gold, medals.bronze], latest: recentSignups[0]?.publicId }
      }
      await works(one, "gold")
      await dashboard("year")
      await works(one, "bronze")
      const latest = (await student()).public_id
      later(299)
      expect(await read()).toEqual({ figures: [1, 1, 0], latest })
      later(301)
      expect(await read()).toEqual({ figures: [2, 1, 1], latest })
    }),
  )

  it(
    "deux filtres, ou un filtre et la vue nationale, ne partagent jamais une entrée",
    inRollback(async () => {
      const works = await yearSessions()
      const [here, there] = [await drena("Abidjan 1"), await drena("Bouaké")]
      for (const _ of [1, 2]) await works(await placed(here), "silver")
      await works(await placed(there), "diamond")
      const read = (of: string | null) => dashboard("year", { of })
      const national = await read(null)
      const boards = [national, await read(here.public_id), await read(there.public_id)]
      expect(boards.map((board) => [board.drena?.name, board.completedSessionsCount, board.medals])).toEqual([
        [undefined, 3, { ...NO_MEDAL, silver: 2, diamond: 1 }],
        ["Abidjan 1", 2, { ...NO_MEDAL, silver: 2 }],
        ["Bouaké", 1, { ...NO_MEDAL, diamond: 1 }],
      ])
      expect(await read("inconnue")).toEqual(national)
    }),
  )

  it(
    "7 et 30 jours se lisent en direct à chaque fois",
    inRollback(async () => {
      await (await yearSessions())(await placed(), "gold")
      for (const key of ["7d", "30d"]) {
        await dashboard(key)
        expect(
          (await statementsOf(() => dashboard(key))).some((sql) => sql.includes("exercise_sessions")),
          key,
        ).toBe(true)
      }
    }),
  )

  it(
    "18 requêtes au plus, 21 sous un filtre, quel que soit le volume",
    inRollback(async () => {
      const exercise = await content()
      const seed = async (times: number) => {
        for (let index = 0; index < times; index++) {
          const room = await support.classroom()
          const by = await teacher({ classrooms: [room] })
          for (const _ of [1, 2]) await done(await student({ classroom: room }), await exercise(), 70)
          await assignment(room, { assigned_by_id: by.id, assignable_id: (await exercise()).id })
        }
      }
      const counts = async () => {
        const { public_id: of } = await db().selectFrom("drenas").orderBy("id").select("public_id").executeTakeFirstOrThrow()
        return [await countQueries(() => dashboard()), await countQueries(() => dashboard("7d", { of }))]
      }
      await seed(1)
      const small = await counts()
      expect(small[0]).toBeLessThanOrEqual(18)
      expect(small[1]).toBeLessThanOrEqual(21)
      await seed(3)
      expect(await counts()).toEqual(small)
    }),
  )
})
