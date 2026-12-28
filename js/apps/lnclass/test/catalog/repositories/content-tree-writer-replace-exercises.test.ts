import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import type { CourseNode } from "@lnclass/domain/catalog/ports/content-tree-writer-port"
import { expect, test } from "vitest"
import { ContentTreeWriter } from "#server/infrastructure/catalog/repositories/content-tree-writer.ts"
import {
  answer,
  assign,
  badge,
  contentAuthor,
  countOf,
  courseNode,
  createClassroom,
  createCourse,
  createEssential,
  createExercise,
  createLevel,
  createMaterial,
  createSession,
  createStudent,
  createSubject,
  defined,
  exerciseNode,
  exerciseOf,
  exercisesIn,
  figure,
  gap,
  isThere,
  lessonWide,
  notionNode,
  offlinePack,
  questionsOf,
  readBy,
  row,
  rows,
  subjectNode,
  subjectsIn,
  testDatabase,
} from "./support.ts"

testDatabase()
const writer = new ContentTreeWriter()

/** « Thalès », publiée : une notion et son exercice, un problème, un sujet et son exercice ; tree : le nœud qui la remplace. */
async function published() {
  const author = await contentAuthor()
  const level = await createLevel()
  const material = await createMaterial()
  const course = await createCourse({
    level,
    material,
    name: "Thalès",
    author_id: author.id,
    figures: [figure("fig", "ancienne"), figure("autre", "gardée")],
    sheet_theme: "burgundy",
    subtitle: "Sous-titre",
  })
  const notion = await createEssential(course, { name: "Calculer une longueur", position: 1, sheet: { remember: "Texte d'avant" } })
  const old = await exerciseOf(notion)
  const problem = await lessonWide(course)
  const subject = await createSubject(course, "Ancien sujet", "Thalès")
  const subjectExercise = await createExercise({ course_id: course.id }, { subject_id: subject.id })
  const tree = (given: Partial<CourseNode> = {}) =>
    courseNode(
      null,
      { levelId: level.id, materialId: material.id },
      {
        name: "Autre nom",
        subtitle: "Autre",
        exercises: [exerciseNode("P1"), exerciseNode("P2")],
        existingId: course.id,
        sheetTheme: "teal",
        notions: [
          notionNode("  Calculer   une longueur ", 1, {
            sheet: { remember: "Nouveau texte" },
            exercises: [exerciseNode("Nouveau 1", { figureKey: "fig" }), exerciseNode("Nouveau 2")],
          }),
        ],
        subjects: [subjectNode("Sujet A", { exercises: [exerciseNode("A1", { figureKey: "neuve" }), exerciseNode("A2")] })],
        figures: [figure("fig", "nouvelle"), figure("neuve", "ajoutée"), figure("inutile", "non citée")],
        ...given,
      },
    )
  return { author, course, notion, old, problem, subjectExercise, tree }
}

test(
  "remplace exercices, problèmes et sujets d'une leçon publiée, en brouillon, sans toucher au cours ni à ses fiches",
  inRollback(async () => {
    const { author, course, notion, old, problem, subjectExercise, tree } = await published()
    const student = await createStudent()
    const session = await createSession(student, old, { status: "completed" })
    await answer(session, defined((await questionsOf(old))[0]).id)
    await badge(student, old, session)
    await offlinePack(student, old)
    await assign(await createClassroom(), subjectExercise)
    const read = await readBy(student, notion)
    const ownGap = await gap(student, notion, session)
    await createSession(student, problem, { kind: "remediation", knowledge_gap_id: ownGap.id })
    const otherNotion = await createEssential(course, { name: "Autre notion", position: 2 })
    const elsewhere = await createSession(student, await exerciseOf(await createEssential(await createCourse())))
    const unrelated = await gap(student, otherNotion, elsewhere)

    expect(await writer.replaceExercises({ courseId: course.id, tree: tree() })).toEqual({
      courses: 1,
      essentials: 0,
      exercises: 6,
      questions: 12,
      answers: 24,
      subjects: 1,
    })
    expect(await row("courses", course.id)).toMatchObject({
      name: "Thalès",
      subtitle: "Sous-titre",
      sheet_theme: "burgundy",
      status: "published",
    })
    expect(await row("essentials", notion.id)).toMatchObject({ sheet: { remember: "Texte d'avant" }, status: "published" })
    expect(await isThere("essential_reads", read.id)).toBe(true)
    expect((await rows("knowledge_gaps")).map(({ id }) => id)).toEqual([unrelated.id])
    expect(await countOf("question_attempts", "exercise_badges", "classroom_assignments", "offline_pack_deliveries")).toEqual([0, 0, 0, 0])
    expect((await rows("exercise_sessions")).map(({ id }) => id)).toEqual([elsewhere.id])
    const subjects = await subjectsIn(course.id)
    expect(subjects.map(({ title }) => title)).toEqual(["Sujet A"])
    expect(await isThere("exercises", old.id)).toBe(false)
    const subjectId = subjects[0]?.id
    const written = await exercisesIn(course.id)
    expect(written.map((exercise) => [exercise.title, exercise.essential_id, exercise.subject_id])).toEqual([
      ["Nouveau 1", notion.id, null],
      ["Nouveau 2", notion.id, null],
      ["P1", null, null],
      ["P2", null, null],
      ["A1", null, subjectId],
      ["A2", null, subjectId],
    ])
    for (const exercise of written) expect(exercise).toMatchObject({ status: "draft", author_id: author.id })
  }),
)

test(
  "les figures citées par les nouveaux exercices remplacent leur clé ou s'ajoutent, les autres restent",
  inRollback(async () => {
    const { course, tree } = await published()
    await writer.replaceExercises({ courseId: course.id, tree: tree() })

    expect((await row("courses", course.id)).figures).toEqual([
      figure("fig", "nouvelle"),
      figure("autre", "gardée"),
      figure("neuve", "ajoutée"),
    ])
  }),
)

test(
  "une leçon en brouillon se remplace de la même façon",
  inRollback(async () => {
    const { course, tree } = await published()
    await db().updateTable("courses").set({ status: "draft", published_at: null }).where("id", "=", course.id).execute()
    await writer.replaceExercises({ courseId: course.id, tree: tree({ subjects: [] }) })

    expect((await row("courses", course.id)).status).toBe("draft")
    expect([(await exercisesIn(course.id)).length, (await subjectsIn(course.id)).length]).toEqual([4, 0])
  }),
)

test(
  "une notion du nœud absente de la leçon lève et ne supprime rien",
  inRollback(async () => {
    const { course, old, tree } = await published()
    const before = await countOf("exercises", "questions", "subjects")
    const notions = [notionNode("Une autre notion", 1, { exercises: [exerciseNode("X")] })]

    await expect(writer.replaceExercises({ courseId: course.id, tree: tree({ notions }) })).rejects.toThrow("Une autre notion")
    expect(await countOf("exercises", "questions", "subjects")).toEqual(before)
    expect(await isThere("exercises", old.id)).toBe(true)
  }),
)
