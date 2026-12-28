import { StaffPosition } from "../../school/entities/staff-position.ts"
import { base58 } from "../../shared/public-id.ts"
import { User } from "./user.ts"

const KINDS = ["team", "school_staff"] as const

export type InvitationKind = (typeof KINDS)[number]
export type InvitationStatus = "accepted" | "revoked" | "expired" | "pending"
export type InvitationFields = {
  readonly id: number
  readonly kind: string
  readonly contact: string
  readonly expiresAt: Date
  readonly teamRole?: string | null
  readonly schoolId?: number | null
  readonly position?: string | null
  readonly invitedById?: number | null
  readonly acceptedAt?: Date | null
  readonly acceptedUserId?: number | null
  readonly revokedAt?: Date | null
}

const includes = (values: readonly string[], value: string): boolean => values.includes(value)
const isKind = (kind: string): kind is InvitationKind => includes(KINDS, kind)

export class Invitation {
  static readonly KINDS = KINDS
  /** Les quatre fonctions de direction (ADR-0092 §4.1), qui remplacent celles de l'ADR-0044. */
  static readonly POSITIONS = StaffPosition.ALL
  /** 72 heures, en millisecondes. */
  static readonly TTL = 72 * 3_600_000
  static readonly TOKEN_LENGTH = 32

  readonly id: number
  readonly kind: InvitationKind
  readonly contact: string
  readonly teamRole: string | null
  readonly schoolId: number | null
  readonly position: string | null
  readonly invitedById: number | null
  readonly expiresAt: Date
  readonly acceptedAt: Date | null
  readonly acceptedUserId: number | null
  readonly revokedAt: Date | null

  constructor(fields: InvitationFields) {
    const { kind, teamRole = null, schoolId = null, position = null } = fields
    if (!isKind(kind)) throw new Error(`type d'invitation inconnu : ${kind}`)
    if (position !== null && !includes(Invitation.POSITIONS, position)) throw new Error(`fonction inconnue : ${position}`)
    if (kind === "team" && (teamRole === null || !includes(User.TEAM_ROLES, teamRole)))
      throw new Error("une invitation d'équipe exige un rôle")
    if (kind === "school_staff" && schoolId === null) throw new Error("une invitation de direction exige une école")
    if (kind === "school_staff" && position === null) throw new Error("une invitation de direction exige une fonction")
    this.id = fields.id
    this.kind = kind
    this.contact = fields.contact
    this.teamRole = teamRole
    this.schoolId = schoolId
    this.position = position
    this.invitedById = fields.invitedById ?? null
    this.expiresAt = fields.expiresAt
    this.acceptedAt = fields.acceptedAt ?? null
    this.acceptedUserId = fields.acceptedUserId ?? null
    this.revokedAt = fields.revokedAt ?? null
  }

  static generateToken(): string {
    return base58(Invitation.TOKEN_LENGTH)
  }

  status({ now }: { now: Date }): InvitationStatus {
    if (this.acceptedAt) return "accepted"
    if (this.revokedAt) return "revoked"
    return now >= this.expiresAt ? "expired" : "pending"
  }
}
