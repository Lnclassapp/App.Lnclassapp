import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { ClassroomPrepareSheetModel } from "#contracts/classroom/classroom-prepare-sheets.ts"
import { t } from "#i18n/server.ts"
import routes from "#server/api/classroom/classroom-prepare-sheets.routes.ts"
import { assignment, done, leave, treated } from "../../../assessment/queries/support.ts"
import {
  createClassroom,
  createCourse,
  createEssential,
  createExercise,
  createLevel,
  createSubject,
  exerciseOf,
} from "../../../catalog/queries/support.ts"
import { type Client, clientFor, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { pupilOf } from "../assessment/copies-support.ts"

withDatabase()
await testApp(routes)

type Id = { id: number }

/** « Thalès » lue depuis la 3e 1 par son enseignante, qui a aussi la 3e 2 du même niveau. */
async function setup() {
  const course = await createCourse({ name: "Thalès" })
  const notion = await createEssential(course, { name: "Réciproque", position: 1 })
  const ex = await exerciseOf(notion, { title: "Exercice notion" })
  const subject = await createSubject(course, "Sujet 1", "Thalès")
  const devoir = await createExercise({ course_id: course.id }, { subject_id: subject.id, title: "Devoir 1", position: 40 })
  const classroom = await createClassroom({ name: "3e 1", level_id: course.level_id })
  const sibling = (given: Parameters<typeof createClassroom>[0]) =>
    createClassroom({ school_id: classroom.school_id, level_id: course.level_id, ...given })
  const other = await sibling({ name: "3e 2" })
  const teacher = await signInAs("teacher", {}, { schoolId: classroom.school_id })
  const teach = (taught: Id) => create("teacher_classrooms", { teacher_id: teacher.user.id, classroom_id: taught.id })
  for (const taught of [classroom, other]) await teach(taught)
  const sheet = `notion-${notion.slug}`
  const path = (domId = sheet, publicId = classroom.public_id, slug = course.slug): `/${string}` =>
    `/api/classrooms/${publicId}/courses/${slug}/feuilles/${domId}`
  return { course, ex, devoir, subject, classroom, sibling, other, teacher, teach, sheet, path }
}
type Context = Awaited<ReturnType<typeof setup>>
const withLesson = (check: (context: Context) => Promise<void>) => inRollback(async () => check(await setup()))

async function read(client: Client, path: string): Promise<ClassroomPrepareSheetModel> {
  const { status, json } = await client.get<ClassroomPrepareSheetModel>(path)
  expect(status).toBe(200)
  return json
}
const classesOf = ({ targets }: ClassroomPrepareSheetModel) => targets?.classrooms.map(({ publicId }) => publicId)

describe("lire la feuille depuis la classe", () => {
  it(
    "l'enseignante : les bascules de cette classe seulement",
    withLesson(async ({ teacher, classroom, other, course, ex, sheet, path }) => {
      const given = await assignment(classroom.id, ex.id)
      await assignment(other.id, ex.id)
      const model = await read(teacher, path())
      expect(model).toMatchObject({
        classroomPublicId: classroom.public_id,
        courseSlug: course.slug,
        courseName: "Thalès",
        sheet: { domId: sheet, kind: "notion", number: 1 },
        mode: "teacher",
        canAssign: true,
        studentsDone: null,
      })
      expect(model.exercises.map(({ publicId, title, status }) => [publicId, title, status])).toEqual([
        [ex.public_id, "Exercice notion", undefined],
      ])
      expect(classesOf(model)).toEqual([classroom.public_id])
      expect(model.targets?.states).toEqual({
        [ex.public_id]: { [classroom.public_id]: { assignmentPublicId: given.public_id, dueOn: null } },
      })
    }),
  )

  it(
    "un sujet se lit de même",
    withLesson(async ({ teacher, classroom, subject, devoir, path }) => {
      const model = await read(teacher, path(`sujet-${subject.position}`))
      expect(model.sheet).toMatchObject({ kind: "subject", number: 1 })
      expect([classesOf(model), model.exercises[0]?.publicId]).toEqual([[classroom.public_id], devoir.public_id])
    }),
  )

  it(
    "la direction du même établissement lit la réussite, sans assigner",
    withLesson(async ({ classroom, ex, path }) => {
      await pupilOf(classroom.id)
      const { mode, canAssign, targets, success, studentsDone } = await read(
        await signInAs("school_admin", {}, { schoolId: classroom.school_id }),
        path(),
      )
      expect({ mode, canAssign, targets, studentsDone }).toEqual({ mode: "teacher", canAssign: false, targets: null, studentsDone: null })
      expect(success).toEqual({ [ex.public_id]: { presentCount: 1, doneCount: 0, passedCount: 0 } })
    }),
  )

  it(
    "l'équipe : cette classe seulement, le statut et le nombre d'élèves qui l'ont fait",
    withLesson(async ({ classroom, ex, path }) => {
      await treated((await pupilOf(classroom.id)).id, ex.id, 80)
      const model = await read(await signInAs("team"), path())
      expect(classesOf(model)).toEqual([classroom.public_id])
      expect(model).toMatchObject({ mode: "team", exercises: [{ status: "published" }], studentsDone: { [ex.public_id]: 1 } })
    }),
  )

  it(
    "feuille inconnue : la leçon dans la classe et son message",
    withLesson(async ({ teacher, classroom, course, path }) => {
      expect((await teacher.get(path("sujet-9"))).json).toEqual({
        redirect: `/classrooms/${classroom.public_id}/courses/${course.slug}`,
        flash: { kind: "alert", message: t("catalog.courses.sheets.gone") },
      })
    }),
  )
})

describe("ce que la classe a fait", () => {
  it(
    "non assigné : combien l'ont fait sur combien, sans médaille",
    withLesson(async ({ teacher, classroom, ex, path }) => {
      const awa = await pupilOf(classroom.id)
      await pupilOf(classroom.id)
      expect((await read(teacher, path())).success).toEqual({ [ex.public_id]: { presentCount: 2, doneCount: 0, passedCount: 0 } })
      await done(awa.id, ex.id, 80)
      const { success, medals } = await read(teacher, path())
      expect(success[ex.public_id]).toMatchObject({ presentCount: 2, doneCount: 1 })
      expect(medals).toEqual({})
    }),
  )

  it(
    "assigné : les médailles des élèves présents, ni un ancien élève, ni une autre classe",
    withLesson(async ({ teacher, classroom, other, ex, path }) => {
      const given = await assignment(classroom.id, ex.id)
      const elsewhere = await assignment(other.id, ex.id)
      const hand = async (taught: Id, score: number, { id }: Id) => {
        const pupil = await pupilOf(taught.id)
        await treated(pupil.id, ex.id, score, { classroom_assignment_id: id })
        return pupil
      }
      for (const score of [90, 95, 72]) await hand(classroom, score, given)
      await leave((await hand(classroom, 90, given)).id)
      await hand(other, 90, elsewhere)
      const { medals, success } = await read(teacher, path())
      expect(medals[ex.public_id]).toMatchObject({ gold: 2, silver: 1 })
      expect(medals[ex.public_id]?.bronze ?? 0).toBe(0)
      expect(success[ex.public_id]).toMatchObject({ presentCount: 3, doneCount: 3 })
    }),
  )
})

describe("droits", () => {
  it(
    "sans compte 401 ; élève et autre enseignant 403 ; direction d'un autre établissement 404",
    withLesson(async ({ classroom, path }) => {
      await expectRights(`GET ${path()}`, { visitor: 401, student: 403, teacher: 403, team: 200, school_admin: 404 })
      const reply = await (await clientFor(await pupilOf(classroom.id))).get(path())
      expect(reply.status).toBe(403)
      expect(reply.text).not.toContain("Exercice notion")
    }),
  )

  it(
    "classe ou leçon inconnue, leçon d'un autre niveau, classe archivée : 404",
    withLesson(async ({ teacher, teach, sibling, sheet, path }) => {
      const younger = await sibling({ name: "6ème 1", level_id: (await createLevel()).id })
      const archived = await sibling({ name: "3e 3", status: "archived" })
      for (const taught of [younger, archived]) await teach(taught)
      const paths = [
        path(sheet, "inconnue"),
        path(sheet, undefined, "inconnu"),
        path(sheet, younger.public_id),
        path(sheet, archived.public_id),
      ]
      for (const url of paths) expect((await teacher.get(url)).status, url).toBe(404)
    }),
  )
})
