import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, test } from "vitest"
import type { ClassroomCourseModel } from "#contracts/classroom/classroom-courses.ts"
import routes from "#server/api/classroom/classroom-courses.routes.ts"
import {
  assign,
  createClassroom,
  createCourse,
  createEssential,
  createExercise,
  createMaterial,
  createSeries,
  createSubject,
  exerciseOf,
  lessonWide,
  revisionSheet,
} from "../../../catalog/queries/support.ts"
import { type Client, clientFor, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"

withDatabase()
await testApp(routes)

type Id = { id: number }
type View<V> = Extract<ClassroomCourseModel, { view: V }>

/** Une leçon de deux notions et un exercice de toute la leçon, vue par l'enseignante de la classe. */
async function setup() {
  const course = await createCourse({
    name: "Génétique et évolution",
    material: await createMaterial("SVT"),
    series: await createSeries("D"),
    subtitle: "Leçon 3 · Progression DPFC 2026-2027",
  })
  const school = await create("schools", { name: "Lycée Classique" })
  const at = { school_id: school.id, level_id: course.level_id, series_id: course.series_id }
  const classroom = await createClassroom({ name: "Tle D 1", ...at })
  const teacher = await signInAs("teacher", {}, { schoolId: school.id })
  const teach = (taught: Id) => create("teacher_classrooms", { teacher_id: teacher.user.id, classroom_id: taught.id })
  await teach(classroom)
  const meiose = await createEssential(course, { name: "La méiose", position: 1 })
  const mitose = await createEssential(course, { name: "La mitose", position: 2 })
  const exMeiose = await exerciseOf(meiose, { title: "Exercice méiose" })
  const exMitose = await exerciseOf(mitose, { title: "Exercice mitose" })
  await lessonWide(course, { title: "Exercice de toute la leçon" })
  const path = (publicId = classroom.public_id, slug = course.slug): `/${string}` => `/api/classrooms/${publicId}/courses/${slug}`
  return { course, school, at, classroom, teacher, teach, meiose, mitose, exMeiose, exMitose, path }
}
type Context = Awaited<ReturnType<typeof setup>>
const withLesson = (check: (context: Context) => Promise<void>) => inRollback(async () => check(await setup()))

async function read<V extends ClassroomCourseModel["view"]>(client: Client, path: string, view: V): Promise<View<V>> {
  const { status, json } = await client.get<ClassroomCourseModel>(path)
  expect(status).toBe(200)
  expect(json.view).toBe(view)
  return json as View<V>
}

describe("droits", () => {
  test(
    "sans compte 401 ; élève et autre enseignant 403 ; équipe 200 ; direction d'un autre établissement 404",
    withLesson(async ({ path }) => {
      await expectRights(`GET ${path()}`, { visitor: 401, student: 403, teacher: 403, team: 200, school_admin: 404 })
    }),
  )

  test(
    "l'élève de la classe reçoit 403, sans la leçon",
    withLesson(async ({ classroom, path }) => {
      const student = await create("users", { role: "student" })
      await create("classroom_students", { classroom_id: classroom.id, student_id: student.id, primary: true, joined_at: new Date() })
      const reply = await (await clientFor(student)).get(path())
      expect(reply.status).toBe(403)
      expect(reply.text).not.toContain("Génétique")
    }),
  )

  test(
    "la direction de l'établissement lit, sans rien de l'assignation",
    withLesson(async ({ school, path }) => {
      const admin = await signInAs("school_admin", {}, { schoolId: school.id })
      const { course, prepare } = await read(admin, path(), "staff")
      expect(course.name).toBe("Génétique et évolution")
      expect(prepare.interros.map((sheet) => sheet.assigned)).toEqual([undefined, undefined, undefined])
    }),
  )
})

describe("leçon introuvable", () => {
  test(
    "classe inconnue, leçon inconnue, brouillon ou d'un autre niveau : 404",
    withLesson(async ({ teacher, teach, at, course, path }) => {
      const draft = await createCourse({ status: "draft", level: { id: at.level_id }, series: { id: Number(at.series_id) } })
      const elsewhere = await createClassroom({ name: "6ème 1", school_id: at.school_id })
      await teach(elsewhere)
      const paths = [path("inconnue"), path(undefined, "inconnu"), path(undefined, draft.slug), path(elsewhere.public_id, course.slug)]
      for (const wanted of paths) expect((await teacher.get(wanted)).status, wanted).toBe(404)
    }),
  )

  test(
    "classe archivée : 404 pour son enseignant et pour l'équipe",
    withLesson(async ({ teacher, teach, at, path }) => {
      const archived = await createClassroom({ ...at, status: "archived" })
      await teach(archived)
      for (const client of [teacher, await signInAs("team")]) {
        const reply = await client.get(path(archived.public_id))
        expect(reply.status).toBe(404)
        expect(reply.text).not.toContain("Génétique")
      }
    }),
  )
})

describe("enseignant", () => {
  test(
    "l'en-tête et une case par feuille, sans exercice, réponse ni identifiant",
    withLesson(async ({ teacher, classroom, course, path }) => {
      const reply = await teacher.get(path())
      expect(reply.json).toEqual({
        view: "teacher",
        classroomPublicId: classroom.public_id,
        courseSlug: course.slug,
        lesson: {
          course: {
            name: "Génétique et évolution",
            subtitle: "Leçon 3 · Progression DPFC 2026-2027",
            levelName: expect.any(String),
            seriesName: "D",
            materialName: "SVT",
          },
          classroomName: "Tle D 1",
          hasRevision: false,
          gaps: null,
          prepare: {
            interros: [
              { domId: "notion-la-meiose", kind: "notion", number: 1, title: "La méiose", total: 1, assigned: 0 },
              { domId: "notion-la-mitose", kind: "notion", number: 2, title: "La mitose", total: 1, assigned: 0 },
              { domId: "toute-la-lecon", kind: "lesson_wide", number: 3, title: null, total: 1, assigned: 0 },
            ],
            devoirs: [],
            bare: [],
          },
        },
      })
    }),
  )

  test(
    "les exercices assignés sont ceux de cette classe seulement",
    withLesson(async ({ teacher, teach, at, classroom, exMeiose, exMitose, path }) => {
      const other = await createClassroom(at)
      await teach(other)
      await assign(classroom, exMeiose, teacher.user)
      await assign(other, exMitose, teacher.user)
      const { lesson } = await read(teacher, path(), "teacher")
      expect(lesson.prepare.interros.map(({ assigned }) => assigned)).toEqual([1, 0, 0])
    }),
  )

  test(
    "une leçon sans exercice : aucune feuille, la notion garde son repère",
    withLesson(async ({ teacher, at, path }) => {
      const course = await createCourse({ level: { id: at.level_id }, series: { id: Number(at.series_id) } })
      await createEssential(course, { name: "Seule" })
      const { lesson } = await read(teacher, path(undefined, course.slug), "teacher")
      expect(lesson.prepare).toEqual({ interros: [], devoirs: [], bare: [{ essentialSlug: "seule", title: "Seule" }] })
    }),
  )

  test(
    "un exercice en brouillon n'est pas compté ; un sujet a sa feuille",
    withLesson(async ({ teacher, course, meiose, path }) => {
      await exerciseOf(meiose, { title: "Brouillon", status: "draft" })
      const subject = await createSubject(course, "Sujet 1", "Méiose")
      await createExercise({ course_id: course.id }, { subject_id: subject.id })
      const { lesson } = await read(teacher, path(), "teacher")
      expect(lesson.prepare.interros[0]?.total).toBe(1)
      expect(lesson.prepare.devoirs).toEqual([
        { domId: `sujet-${subject.position}`, kind: "subject", number: 1, title: "Sujet 1", total: 1, assigned: 0 },
      ])
    }),
  )

  test(
    "« Dans votre classe » et la fiche : élèves comptés une fois, noms sans identifiant",
    withLesson(async ({ teacher, course, classroom, path }) => {
      const notions = [
        await createEssential(course, { name: "Fiche une", sheet: revisionSheet() }),
        await createEssential(course, { name: "Fiche deux", sheet: revisionSheet() }),
      ]
      const student = await create("users", { role: "student", first_name: "Awa", last_name: "Koné" })
      await create("classroom_students", { classroom_id: classroom.id, student_id: student.id, primary: true, joined_at: new Date() })
      for (const { id } of notions) await create("knowledge_gaps", { student_id: student.id, essential_id: id, status: "pending" })
      const { lesson } = await read(teacher, path(), "teacher")
      expect(lesson.hasRevision).toBe(true)
      expect(lesson.gaps).toMatchObject({ pendingCount: 1, liftedCount: 0, firstNotion: "fiche-une" })
      expect(lesson.gaps?.names).toHaveLength(1)

      const { revision, courseName } = await read(teacher, `${path()}?view=revision`, "revision")
      expect(courseName).toBe(course.name)
      expect(revision?.notions.map(({ classGaps }) => classGaps?.pending.length)).toEqual([1, 1])
      expect(revision?.notions[0]?.status).toBeNull()
    }),
  )
})

test(
  "l'équipe : la même page quelle que soit la vue demandée, les feuilles sans compte d'assignations",
  withLesson(async ({ meiose, path }) => {
    await exerciseOf(meiose, { title: "Brouillon", status: "draft" })
    const { prepare, schoolName, classroomName, revision } = await read(await signInAs("team"), `${path()}?view=revision`, "staff")
    expect([classroomName, schoolName, revision]).toEqual(["Tle D 1", "Lycée Classique", null])
    expect(prepare.interros.map(({ total, assigned }) => [total, assigned])).toEqual([
      [2, undefined],
      [1, undefined],
      [1, undefined],
    ])
  }),
)
