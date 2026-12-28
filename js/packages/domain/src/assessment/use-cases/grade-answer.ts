import type { ErrorRecord } from "../../shared/errors.ts"
import { AttemptInput } from "../dtos/attempt-input.ts"
import { AnswerShuffle } from "../entities/answer-shuffle.ts"
import type { Question } from "../entities/question.ts"
import { FillBlank } from "../entities/question-kinds/fill-blank.ts"
import { Numeric } from "../entities/question-kinds/numeric.ts"
import { Select } from "../entities/question-kinds/select.ts"
import { Written } from "../entities/question-kinds/written.ts"
import { isEmptyText, lengthOf } from "../entities/text.ts"
import type { CopyAttempt } from "../ports/exercise-session-repository-port.ts"
import { errorCodes } from "./error-codes.ts"

export type GradedAnswer = { readonly attempt: CopyAttempt } | { readonly problems: ErrorRecord }

/** Les types qui jugent case par case (ADR cases §4) ; les autres n'ont jamais qu'une case. */
const BLANK_KINDS: readonly unknown[] = [Numeric, FillBlank, Select]
const BLANK_SEPARATOR = " ; "
/** Aucun identifiant n'est négatif : isWellFormed refuse la copie. */
const INVALID_PICK = -1

export const unanswered = (question: Question): CopyAttempt => ({
  questionId: question.id,
  selectedAnswerIds: [],
  responseText: null,
  correct: false,
  unanswered: true,
})

/**
 * Corrige une réponse, en ligne ou rendue hors ligne : même règle, seule la graine change. shuffleSeed : l'identifiant de la
 * session (en ligne) ou de l'exercice (paquet hors connexion) ; les indices postés se relisent dans ce mélange (ADR-0091 §4.4).
 */
export function gradeAnswer(shuffleSeed: number, question: Question, input: AttemptInput): GradedAnswer {
  if (!input.isValid) return { problems: errorCodes(input.errors) }
  if (question.blanks > 1 && BLANK_KINDS.includes(question.kind)) return gradeBlanks(shuffleSeed, question, input)

  const response = responseFor(shuffleSeed, question, input)
  if (!question.isWellFormed(response)) return { problems: question.kind?.INVALID ?? {} }
  if (isTooLongForShortAnswer(question, response)) return { problems: { response_text: ["too_long"] } }

  const text = typeof response === "string"
  return {
    attempt: {
      questionId: question.id,
      selectedAnswerIds: text ? [] : response,
      responseText: text ? response : null,
      correct: question.isCorrect(response),
      unanswered: false,
    },
  }
}

/**
 * Une question à plusieurs cases : une réponse par case, un verdict par case ; correct vaut « toutes les cases justes ».
 * responseText garde les réponses mises bout à bout (la ligne doit porter une réponse), sauf pour une liste, dont les
 * propositions choisies sont dans selectedAnswerIds.
 */
function gradeBlanks(shuffleSeed: number, question: Question, input: AttemptInput): GradedAnswer {
  // Une case sautée est vide ; une case en trop reste, pour que la copie soit refusée.
  const posted = [...input.blanks, ...Array<string>(Math.max(question.blanks - input.blanks.length, 0)).fill("")]
  if (question.kind !== Select) {
    if (!question.isWellFormed(posted)) return { problems: question.kind?.INVALID ?? {} }
    return blanksAttempt(question, question.blankResults(posted), posted, [], posted.join(BLANK_SEPARATOR))
  }

  const shuffled = AnswerShuffle.for({ sessionId: shuffleSeed, questionId: question.id, ids: question.answerIds })
  const picked = posted.map((index) => shownId(shuffled, index))
  if (!question.isWellFormed(picked)) return { problems: Select.INVALID }

  const chosen = picked.filter((id) => id !== null)
  return blanksAttempt(question, question.blankResults(picked), Select.blankTexts(question, picked), chosen, null)
}

const blanksAttempt = (
  question: Question,
  blankResults: readonly boolean[],
  blankResponses: readonly string[],
  selectedAnswerIds: readonly number[],
  responseText: string | null,
): GradedAnswer => ({
  attempt: {
    questionId: question.id,
    selectedAnswerIds,
    responseText,
    correct: blankResults.every(Boolean),
    blankResponses,
    blankResults,
    unanswered: false,
  },
})

/** Vide : la case est laissée vide (null). Illisible ou hors bornes : INVALID_PICK. */
function shownId(shuffled: readonly number[], index: string): number | null {
  if (isEmptyText(index)) return null
  return (AttemptInput.INTEGER.test(index) ? shuffled[Number(index)] : undefined) ?? INVALID_PICK
}

/** Seule la réponse rédigée a droit à 2 000 caractères ; trous et nombre restent à 200 (menace W2). */
const isTooLongForShortAnswer = (question: Question, response: string | readonly number[]): boolean =>
  typeof response === "string" && question.kind !== Written && lengthOf(response) > AttemptInput.RESPONSE_TEXT_MAX

/** Le texte saisi, ou les identifiants que désignent les indices d'affichage, dans l'ordre de l'élève. */
function responseFor(shuffleSeed: number, question: Question, input: AttemptInput): string | readonly number[] {
  if (question.kind?.INPUT === "response_text") return input.responseText ?? ""

  const shuffle = { sessionId: shuffleSeed, questionId: question.id, ids: question.answerIds }
  if (question.kind?.INPUT === "display_order")
    return AnswerShuffle.pick(AnswerShuffle.for({ ...shuffle, avoid: question.idsByPosition }), input.displayOrder)
  return AnswerShuffle.select(AnswerShuffle.for(shuffle), input.displayOrder)
}
