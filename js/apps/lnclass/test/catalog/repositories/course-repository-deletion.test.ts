import { db, transaction } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import type { StudentActivity } from "@lnclass/domain/catalog/entities/student-activity"
import { expect, test } from "vitest"
import { CourseRepository } from "#server/infrastructure/catalog/repositories/course-repository.ts"
import {
  answer,
  assign,
  badge,
  countOf,
  courseText,
  createClassroom,
  createCourse,
  createEssential,
  createExercise,
  createSession,
  createStudent,
  createSubject,
  defined,
  exerciseOf,
  exercisesIn,
  gap,
  isThere,
  lessonWide,
  notionsIn,
  offlinePack,
  questionImage,
  questionsOf,
  readBy,
  row,
  testDatabase,
  testStorage,
  writeCourseText,
} from "./support.ts"

// ADR-0136 : l'activité d'élève se lit source par source (CA-02), sous verrou ; la suppression emporte tout le contenu de la leçon, rien d'autre.
testDatabase()
testStorage()
const repository = new CourseRepository()

async function scene() {
  const course = await createCourse({ name: "Les suites" })
  await writeCourseText(course, "<p>Cours</p>")
  const notion = await createEssential(course, { name: "Suites arithmétiques" })
  const exercise = await exerciseOf(notion)
  const question = defined((await questionsOf(exercise))[0])
  const problem = await lessonWide(course)
  const subject = await createSubject(course, "Sujet", "Suites")
  const subjectExercise = await createExercise({ course_id: course.id }, { subject_id: subject.id })
  const image = await questionImage({ question_id: question.id })
  // Une leçon voisine : sa séance sert de séance « ailleurs » pour isoler chaque source, et elle ne doit rien perdre.
  const neighbour = await createCourse({ name: "Voisine", level: { id: course.level_id }, material: { id: course.material_id } })
  await writeCourseText(neighbour, "<p>Voisine</p>")
  const student = await createStudent()
  const elsewhere = await createSession(student, await exerciseOf(await createEssential(neighbour)), { status: "completed" })
  return { course, notion, exercise, question, problem, subjectExercise, image, neighbour, student, elsewhere }
}
type Scene = Awaited<ReturnType<typeof scene>>

const activityOf = ({ course }: Scene): Promise<StudentActivity | null> => transaction(() => repository.lockForDeletion({ id: course.id }))
const sourcesOf = async (lesson: Scene): Promise<string[]> =>
  Object.entries(defined(await activityOf(lesson))).flatMap(([source, count]) => (count > 0 ? [source] : []))

test(
  "une leçon jamais utilisée n'a pas d'activité",
  inRollback(async () => {
    const lesson = await scene()

    expect((await activityOf(lesson))?.isAny).toBe(false)
    expect((await repository.studentActivity({ id: lesson.course.id })).isAny).toBe(false)
  }),
)

test.for(["exercise", "problem", "subjectExercise"] as const)("CA-02 : une séance commencée compte (%s)", (kind) =>
  inRollback(async () => {
    const lesson = await scene()
    await createSession(lesson.student, lesson[kind])

    expect(await sourcesOf(lesson)).toEqual(["sessions"])
  })(),
)

const assigned = async ({ subjectExercise }: Scene, status: string) => {
  const { id } = await assign(await createClassroom(), subjectExercise)
  const archived_at = status === "archived" ? new Date() : null
  await db().updateTable("classroom_assignments").set({ status, archived_at }).where("id", "=", id).execute()
}
test.for<[string, string, (lesson: Scene) => Promise<unknown>]>([
  ["une réponse, même dans une séance d'une autre leçon", "attempts", (lesson) => answer(lesson.elsewhere, lesson.question.id)],
  ["un badge", "badges", (lesson) => badge(lesson.student, lesson.exercise, lesson.elsewhere)],
  ["une notion lue (la base l'effacerait en cascade)", "reads", (lesson) => readBy(lesson.student, lesson.notion)],
  ["une lacune sur une notion", "gaps", (lesson) => gap(lesson.student, lesson.notion, lesson.elsewhere)],
  ["un pack hors ligne livré", "offlinePacks", (lesson) => offlinePack(lesson.student, lesson.problem)],
  ["un devoir actif", "assignments", (lesson) => assigned(lesson, "active")],
  ["un devoir archivé", "assignments", (lesson) => assigned(lesson, "archived")],
])("CA-02 : %s compte", ([, source, trace]) =>
  inRollback(async () => {
    const lesson = await scene()
    await trace(lesson)

    expect(await sourcesOf(lesson)).toEqual([source])
  })(),
)

test(
  "CA-02 : l'activité lue sans verrou donne le même compte",
  inRollback(async () => {
    const lesson = await scene()
    await readBy(lesson.student, lesson.notion)

    expect((await repository.studentActivity({ id: lesson.course.id })).reads).toBe(1)
  }),
)

test(
  "CA-03 : supprimer emporte la leçon, son contenu, ses images et son texte ; la voisine garde tout",
  inRollback(async () => {
    const lesson = await scene()
    const { course, neighbour, elsewhere, image } = lesson
    const deleted = await transaction(async () => {
      await repository.lockForDeletion({ id: course.id })
      return repository.delete({ id: course.id })
    })

    expect(deleted).toEqual({
      courses: 1,
      essentials: 1,
      exercises: 3,
      questions: 6,
      answers: 24,
      subjects: 1,
      question_images: 1,
      course_text: 1,
    })
    expect(await isThere("courses", course.id)).toBe(false)
    expect(await isThere("question_images", image.id)).toBe(false)
    expect(await courseText(course.id)).toBeUndefined()
    // Il ne reste que la voisine ; l'attache de l'image est partie avec elle.
    expect(await countOf("courses", "essentials", "exercises", "questions", "answers", "subjects", "active_storage_attachments")).toEqual([
      1, 1, 1, 2, 8, 0, 0,
    ])
    expect([(await notionsIn(neighbour.id)).length, (await exercisesIn(neighbour.id)).length]).toEqual([1, 1])
    expect(await isThere("exercise_sessions", elsewhere.id)).toBe(true)
    expect(await courseText(neighbour.id)).toBe("<p>Voisine</p>")
  }),
)

test.for(["draft", "archived"])("CA-04 : une leçon %s se supprime de même", (status) =>
  inRollback(async () => {
    const course = await createCourse({ status })
    await exerciseOf(await createEssential(course, { status }), { status })

    await transaction(async () => {
      expect((await repository.lockForDeletion({ id: course.id }))?.isAny).toBe(false)
      expect((await repository.delete({ id: course.id })).courses).toBe(1)
    })
    expect(await isThere("courses", course.id)).toBe(false)
  })(),
)

test(
  "une trace d'élève oubliée n'est jamais effacée : la clé étrangère annule la suppression",
  inRollback(async () => {
    const { course, exercise, student } = await scene()
    const session = await createSession(student, exercise)

    // PostgreSQL 18 : une suppression refusée par RESTRICT rend 23001, et non plus 23503.
    await expect(transaction(() => repository.delete({ id: course.id }), { requiresNew: true })).rejects.toMatchObject({
      code: expect.stringMatching(/^(23503|23001)$/),
    })
    expect((await row("courses", course.id)).id).toBe(course.id)
    expect(await isThere("exercise_sessions", session.id)).toBe(true)
  }),
)

test("une leçon absente n'a pas d'activité à verrouiller", async () => {
  expect(await transaction(() => repository.lockForDeletion({ id: -1 }))).toBeNull()
})
