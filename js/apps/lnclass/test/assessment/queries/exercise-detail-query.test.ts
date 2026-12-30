import { jsonb } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { ExerciseDetailQuery } from "#server/infrastructure/assessment/queries/exercise-detail-query.ts"
import { database, exerciseWith, image, kindQuestion, pairs, publishedEssential, queriesOf, update } from "./support.ts"

database()
const SOLUTION = /correct|explanation|criteria|numeric_tolerance/

async function setup() {
  const course = await create("courses", {
    status: "published",
    name: "Génétique et évolution",
    level_id: (await create("levels", { name: "Tle" })).id,
    series_id: (await create("series", { name: "D" })).id,
    material_id: (await create("materials", { name: "SVT", category: "science" })).id,
  })
  const essential = await publishedEssential({ course_id: course.id })
  await update("essentials", essential.id, { name: "La méiose" })
  const exercise = await exerciseWith(
    { essential_id: essential.id, title: "Méiose", statement: "Deux divisions successives.", exercise_type: "evaluation" },
    0,
  )
  const no = (content: string) => ({ content, correct: false })
  const second = await kindQuestion(exercise.id, "true_false", ["Vrai", no("Faux")], {
    position: 2,
    content: "La méiose produit des cellules haploïdes.",
    explanation: "n chromosomes.",
  })
  const first = await kindQuestion(exercise.id, "single_choice", [no("Une"), "Deux", no("Trois")], {
    position: 1,
    content: "Combien de divisions ?",
    explanation: "Méiose I, puis méiose II.",
  })
  const detail = async (reveal: boolean, publicId = exercise.public_id) => {
    const row = await new ExerciseDetailQuery().call({ publicId, reveal })
    if (row === null) throw new Error("exercice introuvable")
    return row
  }
  /** Les questions de l'ADR-0115 : nombre, rédigé, cahier, liste. */
  const addHomework = async () => {
    await update("exercises", exercise.id, { statement_blocks: jsonb([{ type: "paragraph", text: "Sujet" }]) })
    await kindQuestion(exercise.id, "numeric", ["4"], { explanation: "4 cm", points: 2.5, unit: "cm" })
    const criteria = ["Je cite", "Je compare"]
    await kindQuestion(exercise.id, "written", [], { explanation: "Corrigé type", points: 3.5, starter: "Car…", criteria })
    await kindQuestion(exercise.id, "notebook", [], { explanation: "Corrigé cahier", points: 1.5 })
    await kindQuestion(exercise.id, "select", ["A", no("B"), no("C")], { explanation: "Parce que." })
  }
  return { course, essential, exercise, first, second, detail, addHomework }
}

describe("ExerciseDetailQuery", () => {
  it(
    "avec reveal : l'exercice, sa fiche, son cours, ses questions dans l'ordre, propositions justes marquées",
    inRollback(async () => {
      const { course, essential, exercise, first, second, detail } = await setup()
      const row = await detail(true)

      expect(row.exercise).toEqual({
        id: exercise.id,
        publicId: exercise.public_id,
        title: "Méiose",
        statement: "Deux divisions successives.",
        exerciseType: "evaluation",
        status: "published",
        statementBlocks: null,
      })
      expect(row.essential).toEqual({ slug: essential.slug, name: "La méiose" })
      expect(row.course).toEqual({
        slug: course.slug,
        name: "Génétique et évolution",
        levelName: "Tle",
        seriesName: "D",
        materialName: "SVT",
        materialCategory: "science",
      })
      expect(row.questions).toMatchObject([
        { id: first.id, position: 1, content: "Combien de divisions ?", explanation: "Méiose I, puis méiose II.", kindName: "choice" },
        { id: second.id, position: 2, questionType: "true_false", explanation: "n chromosomes." },
      ])
      const [une, deux, trois] = first.ids
      expect(row.questions[0]?.answers.toSorted((a, b) => a.position - b.position)).toEqual([
        { id: une, position: 1, content: "Une", correct: false, matchContent: null },
        { id: deux, position: 2, content: "Deux", correct: true, matchContent: null },
        { id: trois, position: 3, content: "Trois", correct: false, matchContent: null },
      ])
    }),
  )

  it(
    "sans reveal, aucune colonne de correction n'est lue, nouveaux types compris",
    inRollback(async () => {
      const { detail, addHomework } = await setup()
      await addHomework()
      const { result, statements } = await queriesOf(() => detail(false))

      expect(statements.some((sql) => sql.includes('"answers"'))).toBe(true)
      expect(statements.filter((sql) => SOLUTION.test(sql))).toEqual([])
      expect(result.questions[0]?.answers.map((answer) => [answer.content, answer.correct]).sort()).toEqual([
        ["Deux", null],
        ["Trois", null],
        ["Une", null],
      ])
      expect(result.questions.map((question) => question.explanation)).toEqual(Array(6).fill(null))
      expect(result.questions[0]?.content).toBe("Combien de divisions ?")
    }),
  )

  it(
    "quatre requêtes, cinq avec un ordre, quel que soit le nombre de questions",
    inRollback(async () => {
      const { exercise, detail } = await setup()
      const count = async (reveal: boolean) => (await queriesOf(() => detail(reveal))).statements.length
      expect(await count(true)).toBeLessThanOrEqual(4)

      for (let index = 0; index < 3; index++) await kindQuestion(exercise.id, "true_false", ["Vrai", { content: "Faux", correct: false }])
      await kindQuestion(exercise.id, "ordering", ["a", "b", "c"])
      expect(await count(true)).toBeLessThanOrEqual(5)
      expect(await count(false)).toBeLessThanOrEqual(5)
    }),
  )

  it(
    "un exercice de toute la leçon : pas de notion, le cours et le sujet ; un cours sans série, un brouillon sans question",
    inRollback(async () => {
      const { course, detail } = await setup()
      const lesson = await exerciseWith({ essential_id: null, course_id: course.id, statement: "Soit un triangle ABC." })
      expect(await detail(false, lesson.public_id)).toMatchObject({
        essential: null,
        course: { slug: course.slug },
        exercise: { id: lesson.id, statement: "Soit un triangle ABC." },
      })

      const draft = await exerciseWith({ status: "draft" }, 0)
      expect(await detail(true, draft.public_id)).toMatchObject({
        course: { seriesName: null },
        exercise: { statement: null, status: "draft" },
        questions: [],
      })
      expect(await new ExerciseDetailQuery().call({ publicId: "inconnu", reveal: true })).toBeNull()
    }),
  )

  it(
    "ordre et relier sans reveal : colonnes mélangées de la graine de l'exercice, jamais l'ordre juste (UDR-0138)",
    inRollback(async () => {
      const { exercise, detail } = await setup()
      const order = await kindQuestion(exercise.id, "ordering", ["un", "deux", "trois", "quatre"])
      const match = await kindQuestion(exercise.id, "matching", pairs(["a", "1"], ["b", "2"], ["c", "3"]))
      const read = async (id: number) => (await detail(false)).questions.find((question) => question.id === id)

      const steps = await read(order.id)
      const texts = steps?.items.map((item) => item.content)
      expect(texts?.toSorted()).toEqual(["deux", "quatre", "trois", "un"])
      expect(texts).not.toEqual(["un", "deux", "trois", "quatre"])
      expect(steps?.items.map((item) => item.index)).toEqual([0, 1, 2, 3])
      expect(await read(order.id)).toEqual(steps)

      const columns = await read(match.id)
      expect(columns).toMatchObject({ prompts: ["a", "b", "c"], answers: [] })
      expect(columns?.items.map((item) => item.content)).not.toEqual(["1", "2", "3"])
      expect(columns?.items.map((item) => item.content).toSorted()).toEqual(["1", "2", "3"])
    }),
  )

  it(
    "nouveaux types : aucun élément sans reveal ; avec reveal, les éléments, la marge et le côté droit (ADR-0091)",
    inRollback(async () => {
      const { exercise, detail } = await setup()
      const number = await kindQuestion(exercise.id, "numeric", ["3,5"], { numeric_tolerance: 0.1 })
      const match = await kindQuestion(exercise.id, "matching", pairs(["a", "1"], ["b", "2"], ["c", "3"]))

      expect((await detail(false)).questions.slice(-2)).toMatchObject([
        { kindName: "numeric", answers: [], numericTolerance: null },
        { kindName: "matching", answers: [] },
      ])
      const shown = (await detail(true)).questions.slice(-2)
      expect(shown[0]).toMatchObject({ id: number.id, numericTolerance: 0.1, answers: [{ content: "3,5" }] })
      expect([shown[1]?.id, shown[1]?.answers.map((answer) => answer.matchContent)]).toEqual([match.id, ["1", "2", "3"]])
    }),
  )

  it(
    "ADR-0115 : points, unité, début de phrase et sujet se lisent partout ; la grille et le corrigé type avec reveal",
    inRollback(async () => {
      const { detail, addHomework } = await setup()
      await addHomework()

      const hidden = await detail(false)
      expect(hidden.exercise.statementBlocks).toEqual([{ type: "paragraph", text: "Sujet" }])
      expect(hidden.questions).toMatchObject([
        { points: 1, unit: null, starter: null, criteria: [] },
        { points: 1 },
        { points: 2.5, unit: "cm", starter: null, criteria: [] },
        { points: 3.5, unit: null, starter: "Car…", criteria: [] },
        { points: 1.5 },
        { questionType: "select" },
      ])
      const choices = hidden.questions[5]?.answers
      expect(choices?.map((answer) => answer.content).sort()).toEqual(["A", "B", "C"])
      expect(choices?.map((answer) => answer.correct)).toEqual([null, null, null])

      const shown = (await detail(true)).questions
      expect(shown[3]).toMatchObject({ criteria: ["Je cite", "Je compare"], explanation: "Corrigé type" })
      expect(shown[4]?.explanation).toBe("Corrigé cahier")
      expect(shown[5]?.answers.toSorted((a, b) => a.position - b.position).map((answer) => answer.correct)).toEqual([true, false, false])
    }),
  )

  it(
    "l'image d'une question ; la figure citée, null sans clé ou clé introuvable",
    inRollback(async () => {
      const { course, exercise, first, detail } = await setup()
      const { public_id: publicId } = await image(first.id)
      const figure = { key: "triangle-thales", kind: "geometry", description: "Un triangle.", params: {}, controls: [] }
      await update("courses", course.id, { figures: jsonb([figure]) })
      const row = await detail(false)
      expect(row.questions.map((question) => question.image)).toEqual([{ publicId, alt: null, width: 64, height: 48 }, null])
      expect(row.figure).toBeNull()

      await update("exercises", exercise.id, { figure_key: "triangle-thales" })
      expect((await detail(false)).figure).toMatchObject({ key: "triangle-thales", kind: "geometry" })
      await update("exercises", exercise.id, { figure_key: "inconnue" })
      expect((await detail(true)).figure).toBeNull()
    }),
  )
})
