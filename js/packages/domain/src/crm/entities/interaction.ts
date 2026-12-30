const KINDS = ["call", "whatsapp", "visit", "demo", "other"] as const
const OUTCOMES = ["positive", "neutral", "negative"] as const
const SOURCES = ["manual", "dictation"] as const
export type InteractionKind = (typeof KINDS)[number]
export type InteractionOutcome = (typeof OUTCOMES)[number]
export type InteractionSource = (typeof SOURCES)[number]

/** Échange noté avec une école ; ajout seul, aucune modification ni suppression. */
export type Interaction = {
  readonly publicId: string | null
  readonly schoolId: number
  readonly authorId: number
  readonly kind: InteractionKind
  readonly occurredAt: Date
  readonly contactId: number | null
  readonly contactName: string | null
  readonly outcome: InteractionOutcome
  readonly nextStep: string | null
  readonly note: string | null
  readonly source: InteractionSource
}

export const Interaction = { KINDS, OUTCOMES, SOURCES, NEXT_STEP_MAX: 200, NOTE_MAX: 2000 } as const
