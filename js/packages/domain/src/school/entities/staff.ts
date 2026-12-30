import { StaffPosition } from "./staff-position.ts"

export type StaffAttributes = {
  readonly userId: number
  readonly userPublicId: string
  readonly schoolId: number
  readonly joinedVia: string
  readonly joinedAt: Date
  readonly archivedAt: Date | null
  readonly archivedById: number | null
  readonly position: string | null
}

const DAY_MS = 86_400_000

/** Rattachement d'un compte de direction à son établissement. */
export class Staff implements StaffAttributes {
  /** ADR-0077 §4 : 3 directions actives arrivées par le code, au plus ; les invitées n'y comptent pas. */
  static readonly CODE_CAP = 3
  /** Une direction arrivée depuis moins de 7 jours ne retire personne ; le bandeau d'arrivée dure autant. */
  static readonly NEWCOMER_DAYS = 7
  /** Un compte archivé se restaure 30 jours, puis il est supprimé. */
  static readonly RETENTION_DAYS = 30
  static readonly JOINED_VIA: readonly string[] = ["invitation", "code"]

  readonly userId: number
  readonly userPublicId: string
  readonly schoolId: number
  readonly joinedVia: string
  readonly joinedAt: Date
  readonly archivedAt: Date | null
  readonly archivedById: number | null
  readonly position: string | null

  constructor(attributes: StaffAttributes) {
    this.userId = attributes.userId
    this.userPublicId = attributes.userPublicId
    this.schoolId = attributes.schoolId
    this.joinedVia = attributes.joinedVia
    this.joinedAt = attributes.joinedAt
    this.archivedAt = attributes.archivedAt
    this.archivedById = attributes.archivedById
    this.position = attributes.position
  }

  get isArchived(): boolean {
    return this.archivedAt !== null
  }

  get isHead(): boolean {
    return this.position === StaffPosition.HEAD
  }

  get isByCode(): boolean {
    return this.joinedVia === "code"
  }

  isNewcomer(now: Date): boolean {
    return this.joinedAt.getTime() > now.getTime() - Staff.NEWCOMER_DAYS * DAY_MS
  }

  get deletionDueAt(): Date | null {
    return this.archivedAt && new Date(this.archivedAt.getTime() + Staff.RETENTION_DAYS * DAY_MS)
  }
}
