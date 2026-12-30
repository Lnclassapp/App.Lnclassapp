import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { FillSheetModel, PrepareSheetModel } from "#contracts/catalog/prepare-sheets.ts"
import { t } from "#i18n/server.ts"
import routes from "#server/api/catalog/prepare-sheets.routes.ts"
import { ExerciseStudentsDoneQuery } from "#server/infrastructure/assessment/queries/exercise-students-done-query.ts"
import { CatalogAssignmentTargetsQuery } from "#server/infrastructure/classroom/queries/catalog-assignment-targets-query.ts"
import { assignment, attempt, done, session, treated } from "../../../assessment/queries/support.ts"
import {
  createClassroom,
  createCourse,
  createEssential,
  createExercise,
  createLevel,
  createMaterial,
  createSubject,
  exerciseOf,
  lessonWide,
} from "../../../catalog/queries/support.ts"
import { type Client, clientFor, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { pupilElsewhere, pupilOf } from "../assessment/copies-support.ts"

withDatabase()
await testApp(routes)
afterEach(() => vi.restoreAllMocks())

type Id = { id: number }
const GONE = { kind: "alert", message: t("catalog.courses.sheets.gone") }
const gone = (redirect: string) => ({ status: 200, json: { redirect, flash: GONE } })
const DAY = 86_400_000

/** « Thalès » : une notion d'un exercice, un sujet de deux devoirs, une classe du niveau, une élève et l'enseignante. */
async function setup() {
  const course = await createCourse({ name: "Thalès", material: await createMaterial("Mathématiques") })
  const notion = await createEssential(course, { name: "Réciproque", position: 1, sheet: { remember: "Retiens." } })
  const ex = await exerciseOf(notion, { title: "Exercice notion", hint: "Relis l'énoncé." })
  const subject = await createSubject(course, "Sujet 1 · Démontrer", "Thalès")
  const devoir = (title: string, position: number, status = "published") =>
    createExercise({ course_id: course.id }, { subject_id: subject.id, title, position, status })
  const devoirs = [await devoir("Devoir 1", 40), await devoir("Devoir 2", 41)] as const
  const classroom = await createClassroom({ name: "3e 1", level_id: course.level_id })
  const student = await pupilOf(classroom.id)
  const pathOf = (sheet: string, slug = course.slug) => `/api/courses/${slug}/feuilles/${sheet}`
  const teacherOf = async (material: Id, taught: Id) => {
    const teacher = await signInAs("teacher", {}, { schoolId: classroom.school_id })
    await create("teacher_school_materials", { teacher_id: teacher.user.id, school_id: classroom.school_id, material_id: material.id })
    await create("teacher_classrooms", { teacher_id: teacher.user.id, classroom_id: taught.id })
    return teacher
  }
  return {
    course,
    ex,
    devoir,
    devoirs,
    classroom,
    student,
    pathOf,
    teacherOf,
    client: await clientFor(student),
    teacher: () => teacherOf({ id: course.material_id }, classroom),
    notionSheet: pathOf(`notion-${notion.slug}`),
    sheetId: `sujet-${subject.position}`,
    devoirSheet: pathOf(`sujet-${subject.position}`),
  }
}
type Context = Awaited<ReturnType<typeof setup>>
const withLesson = (check: (context: Context) => Promise<void>) => inRollback(async () => check(await setup()))

async function read(client: Client, path: string): Promise<PrepareSheetModel> {
  const { status, json } = await client.get<PrepareSheetModel>(path)
  expect(status).toBe(200)
  return json
}
async function fill(client: Client, path: string, query = ""): Promise<FillSheetModel> {
  const { status, json } = await client.get<FillSheetModel>(`${path}/remplir${query}`)
  expect(status).toBe(200)
  return json
}

describe("l'élève", () => {
  it(
    "lit le sujet entier : ni indice, ni réponse, ni verdict, ni titre, ni bascule",
    withLesson(async ({ client, course, devoirs, devoirSheet, notionSheet, sheetId }) => {
      const { exercises, ...model } = await read(client, devoirSheet)
      expect(model).toEqual({
        courseSlug: course.slug,
        courseName: "Thalès",
        materialName: "Mathématiques",
        levelName: expect.any(String),
        sheet: { domId: sheetId, kind: "subject", number: 1, title: "Sujet 1 · Démontrer", total: 1, note: "Thalès" },
        mode: "reading",
        targets: null,
        results: { today: new Date().toISOString().slice(0, 10), done: {}, due: {} },
        studentsDone: null,
        studyRoomAvailable: false,
      })
      expect(exercises.map(({ publicId }) => publicId)).toEqual(devoirs.map(({ public_id }) => public_id))

      const notion = await client.get<PrepareSheetModel>(notionSheet)
      expect(notion.json.sheet).toMatchObject({ kind: "notion", number: 1, title: "Réciproque" })
      expect(notion.json.exercises[0]?.questions.map(({ choices }) => [...choices].sort())).toEqual(
        Array.from({ length: 2 }, () => ["Proposition 1", "Proposition 2", "Proposition 3", "Proposition 4"]),
      )
      expect(notion.text).not.toMatch(/Relis l|"(hint|response|verdict|correct|picked|status|id|title":"Exercice notion)"/)
    }),
  )

  it(
    "voit sa médaille, sa note et sa meilleure copie, jamais celles d'une camarade",
    withLesson(async ({ client, student, classroom, devoirs: [first], devoirSheet }) => {
      await treated(student.id, first.id, 60)
      const best = await treated(student.id, first.id, 75)
      await treated(student.id, first.id, 70)
      await treated((await pupilOf(classroom.id)).id, first.id, 100)
      expect((await read(client, devoirSheet)).results?.done).toEqual({
        [first.public_id]: { sessionPublicId: best.public_id, tier: "silver", gradeOn20: 15 },
      })
    }),
  )

  it(
    "une copie parfaite est en or ; une copie blanche n'est pas faite",
    withLesson(async ({ client, student, devoirs: [first, last], devoirSheet }) => {
      await treated(student.id, first.id, 100)
      await done(student.id, last.id, 0)
      expect((await read(client, devoirSheet)).results?.done).toEqual({
        [first.public_id]: expect.objectContaining({ tier: "gold", gradeOn20: 20 }),
      })
    }),
  )

  it(
    "un devoir de la classe à rendre porte son échéance",
    withLesson(async ({ client, classroom, devoirs: [first], devoirSheet }) => {
      const due_on = new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10)
      await assignment(classroom.id, first.id, { due_on })
      expect((await read(client, devoirSheet)).results).toEqual({
        today: new Date().toISOString().slice(0, 10),
        done: {},
        due: { [first.public_id]: due_on },
      })
    }),
  )

  it(
    "remplit la feuille : propositions, notions mobilisées, et la copie réussie",
    withLesson(async ({ client, student, devoirs: [first, last], ex, devoirSheet, notionSheet }) => {
      const copy = await done(student.id, first.id, 100)
      const { sheet, exercises, redo } = await fill(client, devoirSheet)
      expect([sheet.note, redo]).toEqual(["Thalès", null])
      expect(exercises.map(({ publicId, copy, due }) => ({ publicId, copy, due }))).toEqual([
        { publicId: first.public_id, copy: { sessionPublicId: copy.public_id, passed: true }, due: false },
        { publicId: last.public_id, copy: null, due: false },
      ])
      expect(exercises[1]?.questions[0]).toMatchObject({ number: 1, kind: "mcq", response: null, verdict: null })

      const notion = await fill(client, notionSheet)
      expect(notion.sheet.note).toBe("Retiens.")
      expect(notion.exercises).toMatchObject([{ publicId: ex.public_id, hint: "Relis l'énoncé." }])
    }),
  )

  it(
    "« Refaire l'exercice » : seulement un exercice de la feuille, toute autre valeur est ignorée",
    withLesson(async ({ client, devoirs: [first], ex, devoirSheet }) => {
      expect((await fill(client, devoirSheet, `?redo=${first.public_id}`)).redo).toBe(first.public_id)
      for (const query of [`?redo=${ex.public_id}`, "?redo=inconnu", "?redo=", `?redo[]=${first.public_id}`])
        expect((await fill(client, devoirSheet, query)).redo, query).toBeNull()
    }),
  )

  it(
    "feuille inconnue ou retirée : la leçon et son message",
    withLesson(async ({ client, course, pathOf }) => {
      for (const path of [pathOf("sujet-9"), `${pathOf("sujet-9")}/remplir`, pathOf("n-importe-quoi")])
        expect(await client.get(path), path).toMatchObject(gone(`/courses/${course.slug}`))
    }),
  )

  it(
    "leçon inconnue, en brouillon ou d'un autre niveau : 404",
    withLesson(async ({ client, course, pathOf }) => {
      const draft = await createCourse({ name: "Brouillon", level: { id: course.level_id }, status: "draft" })
      const other = await createCourse({ name: "Autre niveau", level: await createLevel() })
      for (const lesson of [draft, other]) await lessonWide(lesson)
      for (const slug of ["introuvable", draft.slug, other.slug])
        for (const page of ["", "/remplir"]) expect((await client.get(`${pathOf("toute-la-lecon", slug)}${page}`)).status, slug).toBe(404)
    }),
  )
})

describe("l'enseignant", () => {
  it(
    "lit le sujet avec ses classes et ce qui y est assigné ; la feuille à remplir le ramène au sujet",
    withLesson(async ({ teacher, classroom, course, devoirs: [first], ex, devoirSheet, sheetId }) => {
      const client = await teacher()
      const given = await assignment(classroom.id, first.id)
      await assignment(classroom.id, ex.id)
      const model = await read(client, devoirSheet)
      expect(model).toMatchObject({ mode: "teacher", results: null, studentsDone: null, studyRoomAvailable: false })
      expect(model.targets?.classrooms.map(({ publicId }) => publicId)).toEqual([classroom.public_id])
      expect(model.targets?.states).toEqual({
        [first.public_id]: { [classroom.public_id]: { assignmentPublicId: given.public_id, dueOn: null } },
      })
      expect(model.exercises.map(({ title, status }) => [title, status])).toEqual([
        ["Devoir 1", undefined],
        ["Devoir 2", undefined],
      ])
      expect(await client.get(`${devoirSheet}/remplir`)).toMatchObject({
        status: 200,
        json: { redirect: `/courses/${course.slug}/feuilles/${sheetId}` },
      })
    }),
  )

  it(
    "lit encore la feuille quand les classes où assigner ne se lisent plus",
    withLesson(async ({ teacher, ex, notionSheet }) => {
      vi.spyOn(CatalogAssignmentTargetsQuery.prototype, "call").mockResolvedValue(null)
      const { targets, exercises } = await read(await teacher(), notionSheet)
      expect([targets, exercises.map(({ publicId }) => publicId)]).toEqual([null, [ex.public_id]])
    }),
  )

  it(
    "B-046 : 404 pour une autre matière",
    withLesson(async ({ teacherOf, classroom, devoirSheet }) => {
      const client = await teacherOf(await createMaterial("Matière étrangère"), classroom)
      expect((await client.get(devoirSheet)).status).toBe(404)
    }),
  )

  it(
    "sans classe du niveau : aucune cible, et le niveau à dire",
    withLesson(async ({ teacherOf, course, classroom, devoirSheet }) => {
      const elsewhere = await createClassroom({ name: "6ème 1", school_id: classroom.school_id, level_id: (await createLevel()).id })
      const { targets, levelName } = await read(await teacherOf({ id: course.material_id }, elsewhere), devoirSheet)
      expect(targets).toEqual({ classrooms: [], states: {}, scopeLabel: levelName })
    }),
  )

  it(
    "« Ajouter aux Révisions » : seulement avec une classe du pilote",
    withLesson(async ({ teacherOf, course, classroom, devoirSheet }) => {
      const at = { school_id: classroom.school_id, level_id: course.level_id }
      const pilot = await createClassroom({ name: "3e 2", study_room_pilot: true, ...at })
      const material = { id: course.material_id }
      expect((await read(await teacherOf(material, pilot), devoirSheet)).studyRoomAvailable).toBe(true)
      expect((await read(await teacherOf(material, classroom), devoirSheet)).studyRoomAvailable).toBe(false)
    }),
  )
})

describe("l'équipe et la direction", () => {
  it(
    "l'équipe lit aussi les brouillons, avec leur statut ; la feuille à remplir la ramène au sujet",
    withLesson(async ({ devoir, course, devoirSheet, sheetId }) => {
      await devoir("Brouillon", 50, "draft")
      const client = await signInAs("team")
      const { mode, exercises, studentsDone } = await read(client, devoirSheet)
      expect([mode, studentsDone]).toEqual(["team", {}])
      expect(exercises.map(({ title, status }) => [title, status])).toEqual([
        ["Devoir 1", "published"],
        ["Devoir 2", "published"],
        ["Brouillon", "draft"],
      ])
      expect((await client.get(`${devoirSheet}/remplir`)).json).toEqual({ redirect: `/courses/${course.slug}/feuilles/${sheetId}` })
    }),
  )

  it(
    "l'équipe compte les élèves distincts, copies terminées seulement",
    withLesson(async ({ devoirs: [first, last], devoirSheet }) => {
      const pupil = await pupilElsewhere()
      for (const score of [40, 90]) await treated(pupil.id, first.id, score)
      await attempt(await session((await pupilElsewhere()).id, first.id))
      for (let index = 0; index < 2; index += 1) await treated((await pupilElsewhere()).id, last.id, 70)
      expect((await read(await signInAs("team"), devoirSheet)).studentsDone).toEqual({ [first.public_id]: 1, [last.public_id]: 2 })
    }),
  )

  it(
    "le compte des élèves ne se lit que pour l'équipe",
    withLesson(async ({ teacher, client, devoirSheet }) => {
      const count = vi.spyOn(ExerciseStudentsDoneQuery.prototype, "call")
      for (const reader of [await teacher(), client]) expect((await read(reader, devoirSheet)).studentsDone).toBeNull()
      expect(count).not.toHaveBeenCalled()
    }),
  )

  it(
    "la direction lit l'épreuve, sans statut ni compte",
    withLesson(async ({ devoirSheet }) => {
      const model = await read(await signInAs("school_admin"), devoirSheet)
      expect(model).toMatchObject({ mode: "teacher", results: null, studentsDone: null, targets: null })
      expect(model.exercises.some((exercise) => "status" in exercise)).toBe(false)
    }),
  )

  it(
    "sans compte : 401 ; une leçon hors du niveau de l'élève ou de la matière de l'enseignant : 404",
    withLesson(async ({ devoirSheet }) => {
      const rights = { visitor: 401, student: 404, teacher: 404, school_admin: 200, team: 200 }
      await expectRights(`GET ${devoirSheet as `/${string}`}`, rights)
      await expectRights(`GET ${devoirSheet as `/${string}`}/remplir`, rights)
    }),
  )
})
