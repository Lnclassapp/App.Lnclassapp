import type { ErrorRecord } from "../../../shared/errors.ts"
import type { Question } from "../question.ts"

/** Une réponse de l'élève : un texte (une case), une liste de textes (une par case) ou des identifiants (null : case laissée vide). */
export type QuestionResponse = string | null | readonly (string | number | null)[]

/** Ce qu'une règle de structure lit d'une réponse : Answer, ou une proposition importée. */
export type AnswerParts = {
  readonly content: string | null
  readonly correct: boolean | null
  readonly matchContent?: string | null
  readonly blank?: number | null
}

export type QuestionParts = {
  readonly questionType: string
  readonly answers: readonly AnswerParts[]
  readonly content: string
  readonly numericTolerance: number | null
  readonly explanation: string | null
  readonly unit: string | null
  readonly starter: string | null
  readonly criteria: readonly string[]
}

/** Les règles d'un type de question (QuestionKinds de Ruby). */
export interface QuestionKind {
  /** Corrigé par la machine : seules ces questions entrent dans la note (ADR-0115). */
  readonly AUTO_GRADED: boolean
  /** Le champ que la page poste. */
  readonly INPUT: "answer_ids" | "response_text" | "display_order" | "none"
  /** Les erreurs d'une réponse mal formée. */
  readonly INVALID: ErrorRecord
  structureErrors(parts: QuestionParts): string[]
  isWellFormed(question: Question, response: QuestionResponse): boolean
  isCorrect(question: Question, response: QuestionResponse): boolean
  /** Le verdict de chaque case, dans l'ordre des cases. */
  blankResults(question: Question, response: QuestionResponse): boolean[]
  /** Le texte de la proposition choisie dans chaque case (liste seulement), pour question_attempts.blank_responses. */
  blankTexts?(question: Question, ids: QuestionResponse): string[]
}

export type PickedId = string | number | null

/** Array(response) de Ruby. */
export const listOf = (response: QuestionResponse): readonly PickedId[] =>
  response === null ? [] : typeof response === "string" ? [response] : response

export const isSameList = (left: readonly PickedId[], right: readonly PickedId[]): boolean =>
  left.length === right.length && left.every((id, index) => id === right[index])

const sorted = (ids: readonly PickedId[]): PickedId[] => [...ids].sort((a, b) => Number(a) - Number(b))
export const isSameSet = (left: readonly PickedId[], right: readonly PickedId[]): boolean => isSameList(sorted(left), sorted(right))
