import { failure, type Result, success } from "../../shared/result.ts"

export type InterviewState = "none" | "contacted" | "interviewed"

type UserInterviewFields = {
  userId: number
  contactedAt?: Date | null
  interviewedAt?: Date | null
  notes?: string | null
  updatedById?: number | null
  updatedAt?: Date | null
}
type Author = { at: Date; by: number }

/** Le suivi d'un utilisateur par l'équipe : contacté, entretien fait, notes ; immuable. */
export class UserInterview {
  static readonly MAX_NOTES = 2000

  readonly userId: number
  readonly contactedAt: Date | null
  readonly interviewedAt: Date | null
  readonly notes: string | null
  readonly updatedById: number | null
  readonly updatedAt: Date | null

  constructor(fields: UserInterviewFields) {
    this.userId = fields.userId
    this.contactedAt = fields.contactedAt ?? null
    this.interviewedAt = fields.interviewedAt ?? null
    this.notes = fields.notes ?? null
    this.updatedById = fields.updatedById ?? null
    this.updatedAt = fields.updatedAt ?? null
  }

  get state(): InterviewState {
    if (this.interviewedAt) return "interviewed"
    return this.contactedAt ? "contacted" : "none"
  }

  /** Une date déjà posée n'est jamais réécrite : le premier contact et le premier entretien font foi. */
  contact({ at, by }: Author): UserInterview {
    return this.#with({ contactedAt: this.contactedAt ?? at, updatedById: by, updatedAt: at })
  }

  /** Un entretien fait suppose un contact : contactedAt est posé s'il est vide. */
  interview({ at, by }: Author): UserInterview {
    return this.#with({ contactedAt: this.contactedAt ?? at, interviewedAt: this.interviewedAt ?? at, updatedById: by, updatedAt: at })
  }

  /** invalid { notes: ["too_long"] } au-delà de MAX_NOTES caractères. */
  writeNotes(text: string, { at, by }: Author): Result<UserInterview> {
    if ([...text].length > UserInterview.MAX_NOTES) return failure("invalid", { notes: ["too_long"] })
    return success(this.#with({ notes: text, updatedById: by, updatedAt: at }))
  }

  #with(changes: Partial<UserInterviewFields>): UserInterview {
    return new UserInterview({ ...this, ...changes })
  }
}
