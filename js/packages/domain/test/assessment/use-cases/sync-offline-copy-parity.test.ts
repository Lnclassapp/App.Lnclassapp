import { readFileSync } from "node:fs"
import { expect, test } from "vitest"
import { gradeCopy, type Question as PackQuestion } from "../../../../grader/src/index.ts"
import { AnswerShuffle } from "../../../src/assessment/entities/answer-shuffle.ts"
import type { Question } from "../../../src/assessment/entities/question.ts"
import { EXERCISE_ID, exercise, okValue, only, question } from "../fakes.ts"
import { offline } from "./offline-copy.ts"

// hors-connexion, Lot C (CA-6, CA-8) : de bout en bout, le paquet est corrigé par le correcteur de l'appareil, la copie qu'il range est
// synchronisée, et le serveur la recorrige à la même note. Les réponses de la table partagée sont posées sur l'ordre d'affichage réel du
// paquet (la table a le sien) ; un écart de traduction (rang, graine, avoid) fait sortir une note différente.
type Response = { display_order?: unknown[]; response_text?: string; blanks?: Record<string, unknown> }
type Case = { name: string; question: PackQuestion & { content: string }; response: Response; expected: { correct: boolean } }

const TABLE_URL = new URL("../../../../../../test/fixtures/files/offline/grading_cases.json", import.meta.url)
const TABLE: { questions: Case[] } = JSON.parse(readFileSync(TABLE_URL, "utf8"))
const GRADED = TABLE.questions.filter(({ question: { question_type } }) => !["written", "notebook"].includes(question_type))
const SHUFFLED = ["choice", "select", "ordering", "matching"]
const ORDERED = ["ordering", "matching"]

const entity = ({ id, question_type, content, points, unit = null, numeric_tolerance, answers }: Case["question"]): Question =>
  question(
    id,
    question_type,
    answers.map((answer) => [100 + answer.position, answer.content, answer.correct, answer.blank ?? 0, answer.match_content ?? null]),
    { position: 1, content, points: Number(points), unit, numericTolerance: numeric_tolerance ? Number(numeric_tolerance) : null },
  )

/** La question telle que le paquet la sert : display, les rangs dans l'ordre mélangé dont la graine est l'exercice. */
function packed(raw: Case["question"], { id: questionId, answerIds: ids }: Question): PackQuestion {
  const { display: _, ...served } = raw
  if (!SHUFFLED.includes(raw.kind)) return served
  const avoid = ORDERED.includes(raw.kind) ? { avoid: ids } : {}
  return { ...served, display: AnswerShuffle.for({ sessionId: EXERCISE_ID, questionId, ids, ...avoid }).map((id) => ids.indexOf(id)) }
}

/** La table dit « place j de ma feuille » ; le paquet a sa propre feuille : on retrouve la place du même rang. */
function onRealSheet({ question: { display: table }, response }: Case, { display: real, kind }: PackQuestion): Response {
  const place = (value: unknown): unknown => {
    const rank = /^-?\d+$/.test(String(value)) ? table?.at(Number(value)) : undefined
    return rank !== undefined && real ? String(real.indexOf(rank)) : value
  }
  const { display_order, blanks } = response
  return {
    ...response,
    ...(display_order ? { display_order: display_order.map(place) } : {}),
    ...(blanks && kind === "select"
      ? { blanks: Object.fromEntries(Object.entries(blanks).map(([key, value]) => [key, place(value)])) }
      : {}),
  }
}

test("la table partagée a des cas à corriger", () => expect(GRADED.length).toBeGreaterThan(50))

test.each(GRADED.map((entry) => [entry.name, entry] as const))(
  "copie locale puis synchronisée : « %s » a la même note",
  async (_, entry) => {
    const given = entity(entry.question)
    const pack = packed(entry.question, given)
    const local = gradeCopy([pack], { [pack.id]: onRealSheet(entry, pack) })

    const { sessions, sync } = offline(exercise([given]))
    okValue(await sync({ answers: local.answers }))

    expect(only(sessions.rows).scorePercent).toBe(local.percent)
    expect(only(local.results).correct).toBe(entry.expected.correct)
    if (Object.keys(local.answers).length > 0) expect(only(sessions.given).correct).toBe(entry.expected.correct)
  },
)
