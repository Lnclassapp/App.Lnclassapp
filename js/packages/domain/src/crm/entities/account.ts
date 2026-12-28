import type { TypeableStage } from "./stage.ts"

const LOST_REASONS = ["price", "equipment", "network", "calendar", "competitor", "no_interest", "other"] as const
export type LostReason = (typeof LOST_REASONS)[number]

export type AccountFields = {
  schoolId: number
  stage: TypeableStage
  ownerId: number | null
  lostReason: LostReason | null
  stageChangedAt: Date | null
}

/** Suivi d'une école : son absence vaut « Prospect » sans responsable. */
export class Account {
  static readonly LOST_REASONS = LOST_REASONS

  readonly schoolId: number
  readonly stage: TypeableStage
  readonly ownerId: number | null
  readonly lostReason: LostReason | null
  readonly stageChangedAt: Date | null

  constructor(fields: AccountFields) {
    this.schoolId = fields.schoolId
    this.stage = fields.stage
    this.ownerId = fields.ownerId
    this.lostReason = fields.lostReason
    this.stageChangedAt = fields.stageChangedAt
  }

  static blank(schoolId: number): Account {
    return new Account({ schoolId, stage: "prospect", ownerId: null, lostReason: null, stageChangedAt: null })
  }

  with(changes: Partial<AccountFields>): Account {
    return new Account({ ...this, ...changes })
  }

  get isOwned(): boolean {
    return this.ownerId !== null
  }
}
