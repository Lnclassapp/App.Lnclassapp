export type InviteLinkChannel = "colleague" | "direction" | "team"

type InviteLinkFields = {
  schoolId: number | null
  schoolActive: boolean | null
  channel: InviteLinkChannel
  referrerId: number | null
  sponsor?: boolean
}

export class InviteLink {
  /** L'établissement du lien ; null : le collègue n'y est plus, ou parrainage. */
  readonly schoolId: number | null
  readonly schoolActive: boolean | null
  readonly channel: InviteLinkChannel
  /** Le collègue (colleague seulement) ; null aussi pour un parrainage dont le collègue est anonymisé. */
  readonly referrerId: number | null
  /** Lien de parrainage, sans établissement : le collègue invité choisit le sien (ADR-0094 §11). */
  readonly sponsor: boolean

  constructor(fields: InviteLinkFields) {
    this.schoolId = fields.schoolId
    this.schoolActive = fields.schoolActive
    this.channel = fields.channel
    this.referrerId = fields.referrerId
    this.sponsor = fields.sponsor ?? false
  }

  get isValid(): boolean {
    return this.sponsor ? this.referrerId !== null : this.schoolId !== null && this.schoolActive === true
  }
}

/** Jeton d'un lien d'invitation /i/<jeton> (ADR-0063, 0083, 0094 §11). */
export interface InviteLinkRepositoryPort {
  /**
   * Cherche le collègue (lien d'un établissement, puis parrainage) d'abord, puis la direction, puis l'équipe
   * (ADR-0083 §5). L'appelant juge avec isValid. → null pour un jeton inconnu
   */
  resolve(input: { token: string }): Promise<InviteLink | null>
}
