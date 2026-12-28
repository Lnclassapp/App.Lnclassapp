import type { PostedAnswer } from "#contracts/assessment/exercise-copies.ts"
import type { PlayQuestion } from "#contracts/assessment/exercise-sessions.ts"

export type KindProps = {
  question: PlayQuestion
  /** Le début du nom des champs : « copy[answers][3] ». */
  name: string
  /** Le début de leurs identifiants : « 3 » donne « q3-… ». */
  number: number | string
  /** Les réponses déjà données (brouillon). Lues au premier rendu : une autre `key` les relit. */
  values?: PostedAnswer | undefined
}

/** AttemptInput::RESPONSE_TEXT_MAX et WRITTEN_TEXT_MAX. */
export const RESPONSE_TEXT_MAX = 200
export const WRITTEN_TEXT_MAX = 2000
/** A, B, C… */
export const letter = (index: number): string => String.fromCharCode(65 + index)
export const LINE_BOX = "rounded-card border border-line bg-white p-4 text-lg leading-loose whitespace-pre-line text-ink sm:p-5"
/** Une réponse juste est cernée de vert, une fausse reste neutre. */
export const FEEDBACK = (correct: boolean): string => (correct ? "border-success bg-success-soft" : "border-line bg-white")

export type FeedbackProps = {
  feedback: {
    readonly correct: boolean
    readonly selectedAnswers: readonly { readonly index: number; readonly content: string }[]
    readonly responseText: string | null
    readonly pairs: readonly { readonly left: string; readonly right: string | null }[]
  }
}
