import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { ContentTreeWriter, NotDraft } from "#server/infrastructure/catalog/repositories/content-tree-writer.ts"
import {
  answer,
  assign,
  contentAuthor,
  countOf,
  courseNode,
  courseText,
  createClassroom,
  createCourse,
  createEssential,
  createLevel,
  createMaterial,
  createSession,
  createStudent,
  defined,
  exerciseNode,
  exerciseOf,
  exercisesIn,
  figure,
  gap,
  isThere,
  lessonWide,
  notionNode,
  notionsIn,
  questionNode,
  questionsOf,
  readBy,
  row,
  testDatabase,
  writeCourseText,
} from "./support.ts"

testDatabase()
const writer = new ContentTreeWriter()

/** « Les suites », leçon v1 publiée ; tree : la leçon v3 du même titre (ADR-0123). */
async function published() {
  const author = await contentAuthor()
  const taxonomy = { level: await createLevel(), material: await createMaterial() }
  const course = await createCourse({ ...taxonomy, name: "Les suites", author_id: author.id, subtitle: "v1" })
  await writeCourseText(course, "<p>Cours v1</p>")
  const notion = await createEssential(course, { name: "Fiche v1", position: 1 })
  const exercise = await exerciseOf(notion)
  const problem = await lessonWide(course)
  const one = (title: string) => exerciseNode(title, { questions: [questionNode(`${title} Q1`)] })
  const tree = courseNode(
    null,
    { levelId: taxonomy.level.id, materialId: taxonomy.material.id },
    {
      name: "Les  suites",
      subtitle: "v3",
      exercises: [one("P1")],
      existingId: course.id,
      sheetTheme: "teal",
      notions: [1, 2].map((rank) => notionNode(`Notion ${rank}`, rank, { exercises: [one(`N${rank}`)] })),
      figures: [figure("f")],
    },
  )
  return { author, taxonomy, course, notion, exercise, problem, tree }
}
const RESULTS = ["exercise_sessions", "question_attempts", "essential_reads", "knowledge_gaps", "classroom_assignments"] as const

test(
  "une leçon v1 publiée est remplacée entière : texte, fiches, exercices et résultats partent, la v3 arrive en brouillon",
  inRollback(async () => {
    const { course, notion, exercise, problem, tree } = await published()
    const student = await createStudent()
    const session = await createSession(student, exercise, { status: "completed" })
    await answer(session, defined((await questionsOf(exercise))[0]).id)
    await readBy(student, notion)
    await gap(student, notion, session)
    await assign(await createClassroom(), problem)

    expect(await writer.replaceLesson({ courseId: course.id, tree })).toEqual({
      courses: 1,
      essentials: 2,
      exercises: 3,
      questions: 3,
      answers: 6,
      subjects: 0,
    })
    expect(await row("courses", course.id)).toMatchObject({
      name: "Les  suites",
      subtitle: "v3",
      sheet_theme: "teal",
      figures: [figure("f")],
      slug: course.slug,
      status: "published",
    })
    expect((await notionsIn(course.id)).map(({ name, status }) => [name, status])).toEqual([
      ["Notion 1", "draft"],
      ["Notion 2", "draft"],
    ])
    expect((await exercisesIn(course.id)).map(({ status }) => status)).toEqual(["draft", "draft", "draft"])
    expect(await isThere("essentials", notion.id)).toBe(false)
    expect(await countOf(...RESULTS)).toEqual([0, 0, 0, 0, 0])
    expect(await courseText(course.id)).toBeUndefined()
  }),
)

test(
  "une leçon en brouillon se remplace de la même façon",
  inRollback(async () => {
    const { course, tree } = await published()
    await db().updateTable("courses").set({ status: "draft", published_at: null }).where("id", "=", course.id).execute()

    expect((await writer.replaceLesson({ courseId: course.id, tree })).essentials).toBe(2)
    expect((await row("courses", course.id)).status).toBe("draft")
  }),
)

test(
  "replaceDraft refuse toujours une leçon publiée",
  inRollback(async () => {
    const { course, notion, tree } = await published()

    await expect(writer.replaceDraft({ courseId: course.id, tree })).rejects.toThrow(NotDraft)
    expect(await isThere("essentials", notion.id)).toBe(true)
  }),
)

test(
  "une leçon voisine garde tout : fiches, exercices, séance, lecture, devoir envoyé et texte du cours",
  inRollback(async () => {
    const { author, taxonomy, course, tree } = await published()
    const neighbour = await createCourse({ ...taxonomy, name: "Voisine", author_id: author.id })
    await writeCourseText(neighbour, "<p>Voisine</p>")
    const sheet = await createEssential(neighbour, { name: "Fiche voisine" })
    const exercise = await exerciseOf(sheet)
    const student = await createStudent()
    await createSession(student, exercise, { status: "completed" })
    await readBy(student, sheet)
    await assign(await createClassroom(), exercise)
    const state = async () => [
      await row("courses", neighbour.id),
      await notionsIn(neighbour.id),
      await exercisesIn(neighbour.id),
      await countOf(...RESULTS),
      await courseText(neighbour.id),
    ]
    const before = await state()

    await writer.replaceLesson({ courseId: course.id, tree })
    expect(before.at(-2)).toEqual([1, 0, 1, 0, 1])
    expect(await state()).toEqual(before)
  }),
)
