import { jsonb } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { AnswerShuffle } from "@lnclass/domain/assessment/entities/answer-shuffle"
import { describe, expect, it } from "vitest"
import { SessionPlayQuery, SessionPlayQuestion } from "#server/infrastructure/assessment/queries/session-play-query.ts"
import {
  attempt,
  database,
  exerciseWith,
  image,
  kindQuestion,
  pairs,
  queriesOf,
  respond,
  type Session,
  session,
  student,
  update,
} from "./support.ts"

database()
const query = new SessionPlayQuery()
const onAnswers = (statements: string[]): string[] => statements.filter((sql) => sql.includes('from "answers"'))
const SOLUTION = /correct|explanation|numeric_tolerance|criteria/

async function setup() {
  const exercise = await exerciseWith({ title: "Méiose" }, 3)
  const [first, second, third] = exercise.questions
  if (!first || !second || !third) throw new Error("trois questions attendues")
  await update("questions", first.id, { explanation: "La méiose donne quatre cellules." })
  const current = await session((await student()).id, exercise.id)
  const play = (on: Session = current, feedbackQuestionId: number | null = null) =>
    row(query.call({ publicId: on.public_id, feedbackQuestionId }))
  const copy = (on: Session = current) => row(query.copy({ publicId: on.public_id }))
  return { exercise, first, second, third, current, play, copy }
}
async function row<T>(read: Promise<T | null>): Promise<T> {
  const found = await read
  if (found === null) throw new Error("session introuvable")
  return found
}
/** Une session neuve sur un exercice d'une seule question. */
async function kindSession(...[type, answers, attributes]: [string, Parameters<typeof kindQuestion>[2], object?]) {
  const exercise = await exerciseWith({}, 0)
  const question = await kindQuestion(exercise.id, type, answers, attributes)
  return { question, on: await session((await student()).id, exercise.id) }
}
const shuffled = (on: Session, questionId: number, ids: number[]) => AnswerShuffle.for({ sessionId: on.id, questionId, ids, avoid: ids })

describe("SessionPlayQuery#call", () => {
  it(
    "session neuve : la question de position la plus basse, progression à 0",
    inRollback(async () => {
      const { exercise, first, current, play } = await setup()
      const read = await play()

      expect(read).toMatchObject({
        sessionPublicId: current.public_id,
        studentId: current.student_id,
        status: "started",
        isCompleted: false,
        exercisePublicId: exercise.public_id,
        exerciseTitle: "Méiose",
        answeredCount: 0,
        resumeNumber: 1,
        questionCount: 3,
        progressPercent: 0,
        lastFeedback: null,
      })
      expect(read.nextQuestion).toMatchObject({ id: first.id, number: 1, content: "<p>Question 1</p>", questionType: "single_choice" })
      expect(read.nextQuestion?.answers.map((answer) => answer.id).sort()).toEqual(first.answers.map((answer) => answer.id).sort())
      expect(read.nextQuestion?.answers.map((answer) => answer.index)).toEqual([0, 1, 2, 3])
    }),
  )

  it(
    "l'ordre est celui des positions, pas des identifiants ; les réponses d'une autre session ne comptent pas",
    inRollback(async () => {
      const { play, copy } = await setup()
      const exercise = await exerciseWith({}, 0)
      const last = await kindQuestion(exercise.id, "true_false", ["Vrai", { content: "Faux", correct: false }], { position: 2 })
      const start = await kindQuestion(exercise.id, "fill_blank", ["x"], { position: 1 })
      const on = await session((await student()).id, exercise.id)
      await respond(await session((await student()).id, exercise.id), start.id, { response_text: "x" })

      expect(await play(on, start.id)).toMatchObject({ nextQuestion: { id: start.id, number: 1 }, lastFeedback: null })
      expect((await copy(on)).questions.map((question) => question.id)).toEqual([start.id, last.id])
    }),
  )

  it(
    "reprise à la première question sans tentative ; toutes tentées, plus de question",
    inRollback(async () => {
      const { first, second, third, current, play } = await setup()
      await attempt(current, { questionId: third.id })
      await attempt(current, { questionId: first.id })
      expect((await play()).nextQuestion).toMatchObject({ id: second.id, number: 2 })

      await attempt(current, { questionId: second.id })
      await update("exercise_sessions", current.id, {
        status: "completed",
        score_percent: 100,
        completed_at: new Date(),
        answered_count: 3,
      })
      expect(await play()).toMatchObject({ nextQuestion: null, isCompleted: true })
    }),
  )

  it(
    "propositions mélangées, dans le même ordre à chaque lecture de la session, autre d'une session à l'autre",
    inRollback(async () => {
      const { exercise, play } = await setup()
      const order = async (on?: Session) => (await play(on)).nextQuestion?.answers.map((answer) => answer.id).join()
      expect(await order()).toBe(await order())

      const others = new Set<string | undefined>()
      for (let index = 0; index < 8; index++) others.add(await order(await session((await student()).id, exercise.id)))
      expect(others.size).toBeGreaterThan(1)
    }),
  )

  it(
    "aucune colonne correct n'est lue, ni avant la réponse ni pour le verdict ; seules les propositions cochées sortent",
    inRollback(async () => {
      const { first, current, play } = await setup()
      const before = await queriesOf(() => play())
      expect(onAnswers(before.statements)).not.toHaveLength(0)
      expect(onAnswers(before.statements).filter((sql) => sql.includes("correct"))).toEqual([])
      const shown = before.result.nextQuestion?.answers ?? []

      const given = await attempt(current, { questionId: first.id, correct: false })
      const { result, statements } = await queriesOf(() => play(current, first.id))
      expect(onAnswers(statements).filter((sql) => sql.includes("correct"))).toEqual([])
      expect(result.lastFeedback).toEqual({
        questionId: first.id,
        number: 1,
        content: "<p>Question 1</p>",
        explanation: "La méiose donne quatre cellules.",
        correct: false,
        questionType: "single_choice",
        kindName: "choice",
        // La lettre affichée est celle que l'élève a vue.
        selectedAnswers: shown.filter((answer) => answer.id === given.selected_answer_ids[0]),
        responseText: null,
        pairs: [],
      })
      expect(result.lastFeedback?.selectedAnswers.map((answer) => answer.content)).toEqual(["Proposition 2"])
    }),
  )

  it(
    "pas de verdict pour une question non tentée, d'un autre exercice ou sans demande ; session inconnue : null",
    inRollback(async () => {
      const { first, current, play } = await setup()
      const elsewhere = (await exerciseWith()).questions[0]?.id ?? 0
      for (const id of [first.id, elsewhere, null]) expect((await play(current, id)).lastFeedback).toBeNull()
      expect(await query.call({ publicId: "inconnue" })).toBeNull()
    }),
  )

  it(
    "la prochaine question porte son image ; sans image, null (ADR-0105)",
    inRollback(async () => {
      const { first, second, current, play } = await setup()
      const { public_id: publicId } = await image(second.id, "Une pile")
      await attempt(current, { questionId: first.id })
      expect((await play()).nextQuestion?.image).toEqual({ publicId, alt: "Une pile", width: 64, height: 48 })

      await attempt(current, { questionId: second.id })
      expect((await play()).nextQuestion?.image).toBeNull()
    }),
  )

  it(
    "trous et nombre : aucune proposition n'est lue avant la réponse, ni pour le verdict",
    inRollback(async () => {
      const { play } = await setup()
      for (const [type, answers] of [
        ["fill_blank", ["Abidjan", "Abijan"]],
        ["numeric", ["-3,5"]],
      ] as const) {
        const { question, on } = await kindSession(type, [...answers])
        const { result, statements } = await queriesOf(() => play(on))
        expect(onAnswers(statements), type).toEqual([])
        expect(result.nextQuestion).toMatchObject({ id: question.id, kindName: type, answers: [], items: [], prompts: [] })

        await respond(on, question.id, { response_text: "41" })
        const verdict = await queriesOf(() => play(on, question.id))
        expect(onAnswers(verdict.statements), type).toEqual([])
        expect(verdict.result.lastFeedback).toMatchObject({ responseText: "41", selectedAnswers: [], pairs: [] })
      }
    }),
  )

  it(
    "ordre : les étapes mélangées par la session, leur indice, aucun identifiant ; verdict dans l'ordre de l'élève",
    inRollback(async () => {
      const { play } = await setup()
      const { question, on } = await kindSession("ordering", ["Écrire", "Développer", "Réduire", "Calculer"])
      const contents = new Map(question.answers.map((answer) => [answer.id, answer.content]))

      const next = (await play(on)).nextQuestion
      expect(next?.items).toEqual(shuffled(on, question.id, question.ids).map((id, index) => ({ index, content: contents.get(id) })))
      expect(next?.answers).toEqual([])

      const order = question.ids.toReversed()
      await respond(on, question.id, { selected_answer_ids: order })
      const verdict = (await play(on, question.id)).lastFeedback
      expect(verdict?.kindName).toBe("ordering")
      expect(verdict?.selectedAnswers).toEqual(
        ["Calculer", "Réduire", "Développer", "Écrire"].map((content, index) => ({ id: null, content, index, blank: 0 })),
      )
    }),
  )

  it(
    "relier : la gauche dans l'ordre, la droite mélangée, aucun identifiant ; verdict : les paires de l'élève",
    inRollback(async () => {
      const { play } = await setup()
      const { question, on } = await kindSession("matching", pairs(["a", "1"], ["b", "2"], ["c", "3"]))
      const rights = new Map(question.answers.map((answer) => [answer.id, answer.match_content]))

      const next = (await play(on)).nextQuestion
      expect(next?.prompts).toEqual(["a", "b", "c"])
      expect(next?.items).toEqual(shuffled(on, question.id, question.ids).map((id, index) => ({ index, content: rights.get(id) })))

      const [one = 0, two = 0, three = 0] = question.ids
      await respond(on, question.id, { selected_answer_ids: [two, one, three] })
      expect((await play(on, question.id)).lastFeedback?.pairs).toEqual([
        { left: "a", right: "2" },
        { left: "b", right: "1" },
        { left: "c", right: "3" },
      ])
    }),
  )

  it("type de question : nombre de propositions à cocher, question comptée", () => {
    const question = (questionType: string) => new SessionPlayQuestion({ id: 1, number: 1, content: "Q", questionType, answers: [] })

    expect(question("multiple_correct_3")).toMatchObject({ expectedCount: 3, isMultiple: true, isCounted: true, points: 1, blanks: 1 })
    expect(question("true_false").isMultiple).toBe(false)
    expect([question("written").isCounted, question("notebook").isCounted]).toEqual([false, false])
    expect(() => question("numeric").expectedCount).toThrow("numeric")
  })
})

describe("SessionPlayQuery#copy", () => {
  it(
    "le sujet et toutes les questions numérotées, mélangées par session, en quatre requêtes sans corrigé",
    inRollback(async () => {
      const { exercise, first, current, copy } = await setup()
      await update("exercises", exercise.id, { statement: "Soit ABC un triangle." })
      const order = await kindQuestion(exercise.id, "ordering", ["un", "deux", "trois", "quatre"])
      const match = await kindQuestion(exercise.id, "matching", pairs(["a", "1"], ["b", "2"], ["c", "3"]))
      await kindQuestion(exercise.id, "fill_blank", ["x"], { content: "Un ___ ici" })
      await image(first.id)
      await update("exercise_sessions", current.id, { question_count: 6 })

      const { result, statements } = await queriesOf(() => copy())
      expect(statements.length).toBeLessThanOrEqual(4)
      expect(statements.filter((sql) => SOLUTION.test(sql))).toEqual([])
      expect(result).toMatchObject({
        sessionPublicId: current.public_id,
        studentId: current.student_id,
        status: "started",
        isStarted: true,
        isCompleted: false,
        exercisePublicId: exercise.public_id,
        statement: "Soit ABC un triangle.",
        questionCount: 6,
        statementBlocks: null,
        figure: null,
        hintedQuestionIds: [],
      })
      expect(result.questions.map((question) => question.number)).toEqual([1, 2, 3, 4, 5, 6])
      const byId = new Map(result.questions.map((question) => [question.id, question]))
      expect(
        byId
          .get(first.id)
          ?.answers.map((answer) => answer.id)
          .sort(),
      ).toEqual(first.answers.map((answer) => answer.id).sort())
      expect(byId.get(first.id)?.answers.map((answer) => answer.index)).toEqual([0, 1, 2, 3])
      expect(byId.get(first.id)?.image).not.toBeNull()
      const steps = byId.get(order.id)?.items.map((item) => item.content)
      expect(steps?.toSorted()).toEqual(["deux", "quatre", "trois", "un"])
      expect(steps).not.toEqual(["un", "deux", "trois", "quatre"])
      expect(byId.get(match.id)?.prompts).toEqual(["a", "b", "c"])
      expect(result.questions.at(-1)?.answers).toEqual([])
    }),
  )

  it(
    "ADR-0115 : points, unité, début de phrase, sujet en blocs, figure et liste de choix, sans corrigé ni grille",
    inRollback(async () => {
      const { exercise, first, copy } = await setup()
      const blocks = [{ type: "table", headers: ["a", "b"], rows: [["1", "2"]] }]
      const figure = { key: "triangle", kind: "geometry", description: "Un triangle ABC.", params: {}, controls: [] }
      await update("exercises", exercise.id, { statement_blocks: jsonb(blocks), figure_key: "triangle" })
      await update("courses", exercise.course_id, { figures: jsonb([figure]) })
      const numeric = await kindQuestion(exercise.id, "numeric", ["4"], { explanation: "4 cm", points: 2.5, unit: "cm" })
      const written = await kindQuestion(exercise.id, "written", [], {
        explanation: "Corrigé type",
        points: 3.5,
        starter: "Car…",
        criteria: ["Je cite"],
      })
      const notebook = await kindQuestion(exercise.id, "notebook", [], { explanation: "Corrigé cahier" })
      const select = await kindQuestion(exercise.id, "select", ["A", { content: "B", correct: false }], { explanation: "Parce que." })

      const { result, statements } = await queriesOf(() => copy())
      expect(statements.length).toBeLessThanOrEqual(4)
      expect(statements.filter((sql) => SOLUTION.test(sql))).toEqual([])
      expect(result.statementBlocks).toEqual(blocks)
      expect(result.figure).toMatchObject({ key: "triangle", kind: "geometry" })
      const byId = new Map(result.questions.map((question) => [question.id, question]))
      expect(byId.get(first.id)).toMatchObject({ points: 1, unit: null, starter: null })
      expect(byId.get(numeric.id)).toMatchObject({ points: 2.5, unit: "cm" })
      expect(byId.get(written.id)).toMatchObject({ points: 3.5, starter: "Car…" })
      expect(byId.get(notebook.id)).toMatchObject({ points: 1, answers: [] })
      expect(byId.get(select.id)?.kindName).toBe("select")
      expect(
        byId
          .get(select.id)
          ?.answers.map((answer) => answer.id)
          .sort(),
      ).toEqual(select.ids.toSorted())
      const serialized = JSON.stringify(result.questions)
      for (const secret of ['correct"', "Corrigé", "Parce que.", "Je cite", "4 cm"]) expect(serialized).not.toContain(secret)
    }),
  )

  it(
    "le mélange est stable à chaque lecture ; session inconnue : null",
    inRollback(async () => {
      const { copy } = await setup()
      expect((await copy()).questions).toEqual((await copy()).questions)
      expect(await query.copy({ publicId: "inconnue" })).toBeNull()
    }),
  )

  it(
    "le nombre de cases, la case de chaque proposition, l'indice annoncé sans son texte, les indices ouverts",
    inRollback(async () => {
      const { copy } = await setup()
      const exercise = await exerciseWith({}, 0)
      const numeric = await kindQuestion(exercise.id, "numeric", ["3", { content: "4", blank: 1 }], { hint: "Secret : le coefficient." })
      await kindQuestion(exercise.id, "select", [
        "mange",
        { content: "dort", correct: false },
        { content: "sort", blank: 1 },
        { content: "boit", correct: false, blank: 1 },
      ])
      await kindQuestion(exercise.id, "fill_blank", ["x"], { hint: "Secret fermé : le piège." })
      const on = await session((await student()).id, exercise.id, { hinted_question_ids: [numeric.id] })

      const read = await copy(on)
      expect(read.questions).toMatchObject([
        { blanks: 2, hasHint: true, hint: "Secret : le coefficient.", isMultiBlank: true },
        { blanks: 2, hasHint: false, hint: null },
        { blanks: 1, hasHint: true, hint: null, isMultiBlank: false },
      ])
      expect(new Map(read.questions[1]?.answers.map((answer) => [answer.content, answer.blank]))).toEqual(
        new Map([
          ["mange", 0],
          ["dort", 0],
          ["sort", 1],
          ["boit", 1],
        ]),
      )
      expect(read.hintedQuestionIds).toEqual([numeric.id])
      expect(JSON.stringify(read)).not.toContain("Secret fermé")
    }),
  )
})

it("figureFor : sans clé, clé introuvable ou figures mal formées, null", () => {
  const figures = [null, 3, { key: "a", kind: "geometry", description: "A", params: {}, controls: [] }]
  expect(SessionPlayQuery.figureFor(figures, "a")?.key).toBe("a")
  for (const [list, key] of [
    [figures, null],
    [figures, " "],
    [figures, "b"],
    [{ key: "a" }, "a"],
    [null, "a"],
  ] as const)
    expect(SessionPlayQuery.figureFor(list, key)).toBeNull()
})
