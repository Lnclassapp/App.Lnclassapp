import { readFileSync } from "node:fs"
import { describe, expect, test } from "vitest"
import { AttemptInput } from "../../../src/assessment/dtos/attempt-input.ts"
import { CopyInput } from "../../../src/assessment/dtos/copy-input.ts"
import { Answer } from "../../../src/assessment/entities/answer.ts"
import { AnswerShuffle } from "../../../src/assessment/entities/answer-shuffle.ts"
import { Grading } from "../../../src/assessment/entities/grading.ts"
import { Question } from "../../../src/assessment/entities/question.ts"
import { FillBlank } from "../../../src/assessment/entities/question-kinds/fill-blank.ts"
import { Numeric } from "../../../src/assessment/entities/question-kinds/numeric.ts"
import type { QuestionResponse } from "../../../src/assessment/entities/question-kinds/question-kind.ts"
import { Select } from "../../../src/assessment/entities/question-kinds/select.ts"
import { Written } from "../../../src/assessment/entities/question-kinds/written.ts"
import { isEmptyText, lengthOf } from "../../../src/assessment/entities/text.ts"

type RawAnswer = { position: number; content: string; match_content: string | null; correct: boolean; blank: number }
type RawQuestion = {
  id: number
  question_type: string
  content: string
  points: string
  unit: string | null
  numeric_tolerance: string | null
  answers: RawAnswer[]
  display: number[]
}
type Outcome = {
  graded?: false
  answered?: boolean
  well_formed?: boolean | null
  blank_results?: readonly boolean[] | null
  correct?: boolean
}
type Case = { name: string; question: RawQuestion; response: unknown; expected: Outcome }
type Table = { questions: Case[]; scores: { name: string; cases: string[]; percent: number }[] }

// CA-6, hors-connexion Lot B (ADR §4.4) : la table que jouent aussi les tests Ruby et le correcteur du navigateur.
const TABLE_URL = new URL("../../../../../../test/fixtures/files/offline/grading_cases.json", import.meta.url)
const TABLE: Table = JSON.parse(readFileSync(TABLE_URL, "utf8"))
const BLANK_KINDS: readonly unknown[] = [Numeric, FillBlank, Select]

/** Le paquet ne porte pas d'identifiant : le rang (indice dans answers) en tient lieu, comme dans display. */
const entity = (raw: RawQuestion, points = raw.points): Question =>
  new Question({
    id: raw.id,
    position: 1,
    content: raw.content,
    explanation: null,
    questionType: raw.question_type,
    answers: raw.answers.map(({ match_content, ...answer }, id) => new Answer({ id, ...answer, matchContent: match_content })),
    numericTolerance: raw.numeric_tolerance === null ? null : Number(raw.numeric_tolerance),
    points: Number(points),
    unit: raw.unit,
  })

const isMultiBlank = (question: Question): boolean => question.blanks > 1 && BLANK_KINDS.includes(question.kind)

function answerFor(question: Question, display: number[], input: AttemptInput): QuestionResponse {
  if (isMultiBlank(question)) {
    const posted = [...input.blanks, ...Array<string>(Math.max(question.blanks - input.blanks.length, 0)).fill("")]
    if (question.kind !== Select) return posted
    return posted.map((index) => (isEmptyText(index) ? null : ((/^\d+$/.test(index) ? display[Number(index)] : undefined) ?? -1)))
  }
  if (question.kind?.INPUT === "response_text") return input.responseText ?? ""
  return question.kind?.INPUT === "display_order"
    ? AnswerShuffle.pick(display, input.displayOrder)
    : AnswerShuffle.select(display, input.displayOrder)
}

/** Ce que SubmitExerciseCopy fait d'une réponse postée, l'ordre d'affichage de la table à la place du mélange. */
function outcome(raw: RawQuestion, response: unknown): Outcome {
  const question = entity(raw)
  if (!question.isAutoGraded) return { graded: false }

  const input = new CopyInput({ sessionPublicId: "x", answers: { [question.id]: response } }).answers.get(question.id)
  if (!input) return { answered: false, well_formed: null, blank_results: null, correct: false }

  const given = answerFor(question, raw.display, input)
  const isTooLong = typeof given === "string" && question.kind !== Written && lengthOf(given) > AttemptInput.RESPONSE_TEXT_MAX
  if (!input.isValid || !question.isWellFormed(given) || isTooLong)
    return { answered: true, well_formed: false, blank_results: null, correct: false }

  const results = isMultiBlank(question) ? question.blankResults(given) : [question.isCorrect(given)]
  return { answered: true, well_formed: true, blank_results: results, correct: results.every(Boolean) }
}

describe("table partagée avec Ruby et le correcteur hors ligne", () => {
  test.each(TABLE.questions)("cas « $name »", ({ question, response, expected }) => {
    expect(outcome(question, response)).toMatchObject(expected)
  })

  test.each(TABLE.scores)("note « $name »", ({ cases, percent }) => {
    const graded = cases.flatMap((reference) => {
      const [, points, name] = /^(?:@([^:]+):)?(.*)$/s.exec(reference) ?? []
      const found = TABLE.questions.find((entry) => entry.name === name)
      if (!found) throw new Error(`cas inconnu : ${name}`)
      const question = entity(found.question, points)
      if (!question.isAutoGraded) return []

      const { well_formed, correct = false, blank_results } = outcome(found.question, found.response)
      const share = well_formed && Grading.shareOf({ blanks: question.blanks, correct, blankResults: blank_results ?? [] })
      return [[question.points, share || false] as const]
    })
    expect(Grading.pointsPercent(graded)).toBe(percent)
  })

  test("elle couvre chaque type de question", () => {
    expect([...new Set(TABLE.questions.map(({ question }) => question.question_type))].sort()).toEqual([...Question.TYPES].sort())
  })
})
