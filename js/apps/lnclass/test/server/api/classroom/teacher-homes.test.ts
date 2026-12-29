import { create } from "@lnclass/db/testing"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { afterEach, describe, expect, vi } from "vitest"
import type { TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import routes from "#server/api/classroom/teacher-homes.routes.ts"
import menus from "#server/api/classroom/teacher-menus.routes.ts"
import { TeacherGuidanceReadRepository } from "#server/infrastructure/classroom/repositories/teacher-guidance-read-repository.ts"
import { type ErrorReport, errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { attempt, done, exerciseWith, student, update } from "../../../assessment/queries/support.ts"
import {
  createClassroom,
  createCourse,
  createEssential,
  createLevel,
  createMaterial,
  createSeries,
} from "../../../catalog/queries/support.ts"
import {
  assign,
  clock,
  databaseAt,
  day,
  declare,
  logEvent,
  setMaterials,
  teacherOf,
  test,
} from "../../../classroom/queries/reads-support.ts"
import { message } from "../../../communication/queries/support.ts"
import { clientFor, expectRights, testApp } from "../../../support/index.ts"

// Mercredi 9 décembre 2026.
databaseAt("2026-12-09T10:00:00Z")
testApp([routes, menus])
afterEach(() => vi.restoreAllMocks())

type Id = { id: number }
type Exercise = Id & { public_id: string }

/** Une classe de Tle D, son enseignant de SVT, quatre élèves. */
async function world({ pupils = 4 } = {}) {
  const school = await create("schools", { name: "Lycée Classique d'Abidjan" })
  const [svt, tle, series] = [await createMaterial("SVT"), await createLevel("Tle", 700), await createSeries("D")]
  const essential = await createEssential(await createCourse({ level: tle, material: svt }))
  const open = (name: string, given: object = {}) =>
    createClassroom({ school_id: school.id, level_id: tle.id, series_id: series.id, name, ...given })
  const classroom = await open("Tle D 1")
  const teacher = await teacherOf({ school, materials: [svt], classrooms: [classroom] })
  const students: Id[] = []
  for (let index = 0; index < pupils; index++) students.push(await student(classroom.id))
  const give = async (
    due: number,
    { to = classroom, title = `Devoir ${due}`, ...given }: { to?: Id; title?: string; status?: string } = {},
  ) => {
    const exercise = await exerciseWith({ essential_id: essential.id, title })
    return { exercise, assignment: await assign(to, exercise, { due_on: day(due), assigned_by_id: teacher.id, ...given }) }
  }
  const handIn = (pupil: Id, { exercise, assignment }: { exercise: Exercise; assignment: Id }) =>
    done(pupil.id, exercise.id, 100, { classroom_assignment_id: assignment.id })
  const home = async (who: Id & { role: string } = teacher) => {
    const { status, json, text } = await (await clientFor(who)).get<TeacherHomeModel>("/api/teachers")
    expect(status).toBe(200)
    // Aucun identifiant interne.
    expect(text).not.toMatch(/"(id|[a-zA-Z]+Id)":\d/)
    return json
  }
  /** Un devoir rendu par tous : ni geste, ni liste de démarrage. */
  const settle = async () => {
    const work = await give(5)
    for (const pupil of students) await handIn(pupil, work)
  }
  const log = (name: string, { ago = 0, ...properties }: Record<string, unknown> & { ago?: number } = {}) =>
    logEvent(name, { on: day(-ago), user_id: teacher.id, role: "teacher", school_id: school.id, classroom_id: classroom.id, properties })
  return { school, svt, tle, essential, open, classroom, teacher, students, give, handIn, home, settle, log }
}

describe("GET /teachers, les droits", () => {
  test("visiteur, élève, direction et équipe refusés ; un enseignant sans établissement va à l'écran d'attente", async () => {
    await expectRights("GET /api/teachers", { visitor: 401, student: 403, school_admin: 403, team: 403, teacher: 200 })
    const lost = await create("users", { role: "teacher" })
    const { json } = await (await clientFor(lost)).get("/api/teachers")
    expect(json).toMatchObject({ redirect: "/account/pending" })
  })

  test("un enseignant qui n'a pas terminé sa configuration voit l'accueil, sans renvoi", async () => {
    const { school, svt, home } = await world()
    expect((await home(await teacherOf({ school, materials: [svt], onboarded: false }))).gettingStarted?.firstClassroomPublicId).toBeNull()
  })
})

describe("« À faire aujourd'hui »", () => {
  test("relancer : trois élèves, le devoir et son échéance ; relancé aujourd'hui, le geste revient demain", async () => {
    const { classroom, students, give, handIn, home, log } = await world()
    const work = await give(-2, { title: "Compter les syllabes de vers" })
    await handIn(students[0] as Id, work)
    expect((await home()).today).toMatchObject([
      {
        kind: "chase",
        classroomPublicId: classroom.public_id,
        classroomName: "Tle D 1",
        count: 3,
        assignmentPublicId: work.assignment.public_id,
        assignmentTitle: "Compter les syllabes de vers",
        dueOn: "2026-12-07",
      },
    ])
    await log("reminder_sent", { assignment_id: work.assignment.id, count: 3, channel: "whatsapp" })
    expect((await home()).today).toEqual([])
    clock("2026-12-10T10:00:00Z")
    expect((await home()).today).toHaveLength(1)
  })

  test("revoir une question : son numéro, ceux qui se trompent ; le suivi ouvert après l'échéance l'efface", async () => {
    const { essential, students, give, handIn, home, log } = await world()
    const work = await give(-1)
    for (const [index, pupil] of students.entries()) {
      const copy = await handIn(pupil, work)
      await attempt(copy, { correct: index === 0 })
    }
    await exerciseWith({ essential_id: essential.id })
    expect((await home()).today).toMatchObject([
      { kind: "remediate", questionNumber: 1, count: 3, answered: 4, assignmentPublicId: work.assignment.public_id },
    ])
    await log("followup_viewed", { object: "assignment", assignment_id: work.assignment.id })
    expect((await home()).today).toEqual([])
  })

  test("donner le prochain devoir : neuf jours depuis le dernier, avec le niveau et la série du catalogue", async () => {
    const { give, home } = await world()
    await give(-8, { status: "archived" })
    expect((await home()).today).toMatchObject([{ kind: "assign_next", count: 9, levelShort: "Tle D", levelSlug: "tle", seriesSlug: "d" }])
  })

  test("un geste par classe, tous comptés ; aucun pour une classe vide, une autre classe ou une autre matière", async () => {
    const { school, tle, teacher, open, give, home } = await world()
    await give(-1)
    for (const name of ["Tle C 1", "Tle C 2"]) {
      const added = await open(name)
      await declare(teacher, added)
      await student(added.id)
      await give(-1, { to: added })
    }
    const [empty, stranger] = [await open("Tle C 9"), await open("Tle D 9")]
    await declare(teacher, empty)
    await student(stranger.id)
    for (const to of [empty, stranger]) await give(-1, { to })
    expect((await home()).today?.map(({ classroomName }) => classroomName)).toEqual(["Tle D 1", "Tle C 1", "Tle C 2"])

    const foreign = await open("Tle E 1")
    const colleague = await teacherOf({ school, materials: [await createMaterial("Maths")], classrooms: [foreign] })
    await student(foreign.id)
    const maths = await exerciseWith({ essential_id: (await createEssential(await createCourse({ level: tle }))).id })
    await assign(foreign, maths, { due_on: day(-1) })
    expect((await home(colleague)).today?.filter(({ kind }) => kind !== "assign_next")).toEqual([])
  })

  test("aucun geste : une liste vide", async () => {
    const { settle, home } = await world()
    await settle()
    expect(await home()).toMatchObject({ today: [], gettingStarted: null })
  })

  test("une lecture en échec est signalée une fois et ne retire que sa section", async () => {
    const { settle, home } = await world()
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const reports: ErrorReport[] = []
    const subscriber = { report: (_error: unknown, options: ErrorReport) => void reports.push(options) }
    errorReporter.subscribe(subscriber)
    try {
      const started = vi.spyOn(TeacherGuidanceReadRepository.prototype, "gettingStarted").mockRejectedValue(new Error("coupé"))
      const first = await home()
      expect(first.gettingStarted).toBeNull()
      expect([first.today?.length, first.classrooms.length]).toEqual([0, 1])
      started.mockRestore()
      await settle()
      vi.spyOn(TeacherGuidanceReadRepository.prototype, "today").mockRejectedValue(new Error("coupé"))
      const second = await home()
      expect([second.today, second.classrooms.length]).toEqual([null, 1])
      expect(reports).toMatchObject([
        { handled: true, severity: "error", context: { screen: "teacher_home_getting_started" } },
        { handled: true, severity: "error", context: { screen: "teacher_home_today" } },
      ])
    } finally {
      errorReporter.unsubscribe(subscriber)
    }
  })
})

describe("la liste de démarrage", () => {
  const steps = ({ gettingStarted }: TeacherHomeModel) => gettingStarted?.steps.map(({ key, done, progress }) => [key, done, progress])

  test("quatre étapes dans l'ordre, puis le lien partagé et le cinquième élève", async () => {
    const { classroom, home, log } = await world()
    const first = await home()
    expect(first.gettingStarted?.firstClassroomPublicId).toBe(classroom.public_id)
    expect(steps(first)).toEqual([
      ["classrooms", true, null],
      ["share", false, null],
      ["students", false, 4],
      ["assignment", false, null],
    ])
    await log("class_link_shared", { channel: "copy", kind: "classroom" })
    await student(classroom.id)
    expect(steps(await home())?.map(([, isDone]) => isDone)).toEqual([true, true, true, false])
  })

  test("partie pour de bon au premier devoir donné", async () => {
    const { home, log } = await world()
    await log("assignment_created", { exercises: 1 })
    expect((await home()).gettingStarted).toBeNull()
  })

  test("sans classe : la liste, et aucune classe ; elle part si un devoir a déjà été donné", async () => {
    const { school, svt, classroom, essential, home } = await world()
    const other = await teacherOf({ school, materials: [svt] })
    const empty = await home(other)
    expect([empty.classrooms, empty.history, empty.gettingStarted?.steps[0]?.done]).toEqual([[], [], false])
    await assign(classroom, await exerciseWith({ essential_id: essential.id }), { assigned_by_id: other.id })
    expect(await home(other)).toMatchObject({ classrooms: [], gettingStarted: null })
  })
})

describe("les classes, les cours et la semaine", () => {
  test("les classes : la plus en retard d'abord, puis la plus occupée, avec l'effectif", async () => {
    const { teacher, open, give, home } = await world({ pupils: 3 })
    const [busy, calm] = [await open("Tle D 8"), await open("Tle D 0")]
    await declare(teacher, busy, calm)
    for (const { id } of [busy, calm]) await student(id)
    await give(-1)
    for (const due of [2, 3]) await give(due, { to: busy })
    expect((await home()).classrooms.map(({ name, levelName, students }) => [name, levelName, students])).toEqual([
      ["Tle D 1", "Tle", 3],
      ["Tle D 8", "Tle", 1],
      ["Tle D 0", "Tle", 1],
    ])
  })

  test("l'établissement par son sigle, sinon son nom ; un niveau par niveau et série ; sans matière, une liste vide", async () => {
    const { school, teacher, home } = await world()
    expect(await home()).toMatchObject({
      on: "2026-12-09",
      schoolLabel: "Lycée Classique d'Abidjan",
      materials: [{ name: "SVT", slug: "svt" }],
      courseLevels: [{ levelSlug: "tle", seriesSlug: "d", label: "Tle D", shortLabel: "Tle D" }],
    })
    await update("schools", school.id, { sigle: "LCA" })
    await setMaterials(teacher, school, [])
    expect(await home()).toMatchObject({ schoolLabel: "LCA", materials: [], history: [] })
  })

  test("l'historique : les devoirs de la semaine et leurs comptes ; ni un devoir ancien, ni une classe sans devoir", async () => {
    const { classroom, students, give, handIn, home } = await world({ pupils: 3 })
    expect((await home()).history).toEqual([])
    const work = await give(3, { title: "Photosynthèse" })
    await handIn(students[0] as Id, work)
    await give(-20)
    expect((await home()).history).toEqual([
      {
        publicId: work.assignment.public_id,
        exerciseTitle: "Photosynthèse",
        classroomPublicId: classroom.public_id,
        classroomName: "Tle D 1",
        dueOn: "2026-12-12",
        pending: 2,
        done: 1,
        present: 3,
        materialName: "SVT",
        materialSlug: "svt",
        materialCategory: "science",
      },
    ])
  })
})

describe("les annonces, l'invitation et les collègues en attente", () => {
  test("CA-2 : les annonces aux enseignants de son établissement, sans leur auteur ; ni ailleurs, ni aux élèves, ni à la direction", async () => {
    const { school, home } = await world()
    expect((await home()).announcements.anyReadable).toBe(false)
    const author = await create("users", { role: "team", first_name: "Zanzibar", last_name: "Quuxington" })
    await message(author, { title: "Chez nous", audience: "teachers", school_id: school.id })
    await message(author, { title: "Ailleurs", audience: "teachers", school_id: (await create("schools")).id })
    for (const audience of ["students", "school_admins"]) await message(author, { title: `Pour ${audience}`, audience })
    const { announcements } = await home()
    expect(announcements.anyReadable).toBe(true)
    const text = JSON.stringify(announcements)
    expect(text).toContain("Chez nous")
    expect(text).not.toMatch(/Ailleurs|Pour |Zanzibar|Quuxington/)
  })

  test("IE-20 : le lien de l'établissement courant ; établissement fermé : ni invitation, ni collègue en attente", async () => {
    const { school, home } = await world()
    const { invite } = await home()
    expect(invite?.schoolName).toBe(school.name)
    expect(invite?.link).toMatch(/^http:\/\/localhost\/i\/[0-9a-f]{12}$/)
    await update("schools", school.id, { status: "draft" })
    expect(await home()).toMatchObject({ invite: null, pendingColleagues: null })
  })

  test("un collègue inscrit sans code attend : son nom, ses matières et le jour de sa demande", async () => {
    const { school, svt, home } = await world()
    expect((await home()).pendingColleagues).toBeNull()
    const colleague = await create("users", { role: "teacher", first_name: "Aya", last_name: "Kouassi" })
    await create("teacher_profiles", { user_id: colleague.id })
    const request = await create("school_join_requests", { teacher_id: colleague.id, school_id: school.id, status: "pending" })
    await setMaterials(colleague, school, [svt])
    expect((await home()).pendingColleagues).toEqual({
      schoolName: school.name,
      requests: [
        {
          publicId: request.public_id,
          name: "Aya Kouassi",
          materials: [{ name: "SVT", category: "science" }],
          requestedOn: toCalendarDate(request.created_at),
        },
      ],
    })
  })
})

test("GET /teachers/menu : l'enseignant seul", async () => {
  await expectRights("GET /api/teachers/menu", { visitor: 401, student: 403, school_admin: 403, team: 403, teacher: 200 })
})
