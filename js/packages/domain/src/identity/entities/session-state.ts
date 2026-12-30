export type SessionStateFields = {
  readonly id: number
  readonly userId: number
  /** Chaîne de users.role. */
  readonly role: string
  readonly createdAt: Date
  readonly lastSeenAt: Date
  readonly secondFactorVerifiedAt: Date | null
  /** Le compte a un second facteur confirmé. */
  readonly secondFactorConfirmed: boolean
  /** L'établissement courant d'une session d'enseignant, null pour son principal (ADR-0094 §4.1). */
  readonly currentSchoolId?: number | null
}

export class SessionState {
  readonly id: number
  readonly userId: number
  readonly role: string
  readonly createdAt: Date
  readonly lastSeenAt: Date
  readonly secondFactorVerifiedAt: Date | null
  readonly secondFactorConfirmed: boolean
  readonly currentSchoolId: number | null

  constructor(fields: SessionStateFields) {
    this.id = fields.id
    this.userId = fields.userId
    this.role = fields.role
    this.createdAt = fields.createdAt
    this.lastSeenAt = fields.lastSeenAt
    this.secondFactorVerifiedAt = fields.secondFactorVerifiedAt
    this.secondFactorConfirmed = fields.secondFactorConfirmed
    this.currentSchoolId = fields.currentSchoolId ?? null
  }

  get isVerified(): boolean {
    return this.secondFactorVerifiedAt !== null
  }

  get isTeam(): boolean {
    return this.role === "team"
  }
}
