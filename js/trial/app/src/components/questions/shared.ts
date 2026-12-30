import type { PackQuestion, PostedAnswer } from "@lnclass/trial-contract"

export type FieldProps = {
  question: PackQuestion
  number: number
  value: PostedAnswer | undefined
  onChange: (value: PostedAnswer) => void
}

export const letter = (index: number): string => String.fromCharCode(65 + index)

/** Mêmes limites que le serveur (AttemptInput) : au-delà, il refuse la copie. */
export const SHORT_MAX = 200
export const WRITTEN_MAX = 2000

export const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
export const SENTENCE = "rounded-card border border-line bg-white p-4 text-lg leading-loose text-ink sm:p-5"
