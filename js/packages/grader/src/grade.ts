// La note est PROVISOIRE : le serveur recorrige toujours la copie.
import { type Attempt, readAttempt } from "./attempt.ts"
import { blanksOf, isMultiBlank, judge } from "./judge.ts"
import type { GradedQuestion, Outcome, Question, QuestionResult, Share, StoredAnswer } from "./types.ts"

const WRITTEN_MAX = 2000
// Divisible par 1 à 6 cases : les parts de points restent des entiers.
const PARTS = 60

export function gradeQuestion(question: Question, response: unknown): GradedQuestion {
  if (question.kind === "notebook") return ungraded(false, null, null)

  const attempt = readAttempt(response)
  if (question.kind === "written") return gradeWritten(attempt)
  if (attempt.empty) return { graded: true, answered: false, well_formed: null, blank_results: null, correct: false, answer: null }

  const results = judge(question, attempt)
  if (results === null) return { graded: true, answered: true, well_formed: false, blank_results: null, correct: false, answer: null }

  const answer = storable(question, attempt)
  return { graded: true, answered: true, well_formed: true, blank_results: results, correct: results.every(Boolean), answer }
}

const ungraded = (answered: boolean, wellFormed: boolean | null, answer: StoredAnswer | null): GradedQuestion => {
  return { graded: false, answered, well_formed: wellFormed, blank_results: null, correct: false, answer }
}

/** Jamais notée ; son texte part avec la copie. PostgreSQL refuse le caractère nul. */
function gradeWritten(attempt: Attempt): GradedQuestion {
  if (attempt.empty) return ungraded(false, null, null)

  const text = attempt.text ?? ""
  const wellFormed = [...text].length <= WRITTEN_MAX && !text.includes("\0")
  return ungraded(true, wellFormed, wellFormed ? { response_text: attempt.text } : null)
}

function storable(question: Question, attempt: Attempt): StoredAnswer {
  if (isMultiBlank(question)) return { blanks: Object.fromEntries(attempt.blanks.map((text, index) => [String(index), text])) }
  if (question.kind === "fill_blank" || question.kind === "numeric") return { response_text: attempt.text }

  return { display_order: attempt.order }
}

/** La part des points d'une question : 0 ou 1 avec une case, cases justes / cases avec plusieurs. */
export function share(question: Question, outcome: Pick<GradedQuestion, "well_formed" | "blank_results" | "correct">): Share {
  if (!outcome.well_formed) return [0, 1]

  const blanks = blanksOf(question)
  if (blanks === 1) return [outcome.correct ? 1 : 0, 1]

  return [(outcome.blank_results ?? []).filter(Boolean).length, blanks]
}

/** La note sur 100, en entiers exacts, arrondie vers le bas une seule fois, à la fin. */
export function pointsPercent(graded: readonly (readonly [points: string | number, share: Share])[]): number {
  let total = BigInt(0)
  let earned = BigInt(0)
  for (const [points, [numerator, denominator]] of graded) {
    const halves = BigInt(Math.round(Number(points) * 2))
    total += halves
    earned += halves * BigInt(numerator) * BigInt(PARTS / denominator)
  }
  return total === BigInt(0) ? 0 : Number((earned * BigInt(100)) / (total * BigInt(PARTS)))
}

/** La copie entière. responses : la réponse postée, par identifiant de question. */
export function gradeCopy(questions: readonly Question[], responses: Readonly<Record<string, unknown>> | null | undefined): Outcome {
  const graded: [string | number, Share][] = []
  const answers: Record<string, StoredAnswer> = {}
  const results = questions.map((question): QuestionResult => {
    const outcome = gradeQuestion(question, responses?.[question.id])
    if (outcome.graded) graded.push([question.points, share(question, outcome)])
    if (outcome.answer) answers[question.id] = outcome.answer
    const { answered, well_formed, blank_results, correct } = outcome
    const verdict = !outcome.graded ? "unscored" : correct ? "correct" : "wrong"
    return { question_id: question.id, verdict, answered, well_formed, blank_results, correct }
  })
  return { percent: pointsPercent(graded), results, answers }
}
