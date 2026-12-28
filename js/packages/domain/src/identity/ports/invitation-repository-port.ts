import type { Result } from "../../shared/result.ts"
import type { Invitation, InvitationKind } from "../entities/invitation.ts"

/** Invitations : une seule en attente par type et par contact (ADR-0036 §4, 0038, 0044). */
export interface InvitationRepositoryPort {
  /** team : teamRole requis ; school_staff : schoolId et position requis. → conflict { contact: ["already_invited"] } */
  create(input: {
    kind: InvitationKind
    contact: string
    teamRole: string | null
    invitedById: number | null
    tokenDigest: string
    expiresAt: Date
    schoolId?: number | null
    position?: string | null
  }): Promise<Result<Invitation>>
  findByTokenDigest(input: { tokenDigest: string }): Promise<Invitation | null>
  /** Révoque les invitations en attente expirées de ce contact, pour qu'il puisse être réinvité. → nombre révoqué */
  revokeExpired(input: { kind: InvitationKind; contact: string; at: Date }): Promise<number>
  /**
   * À la suppression d'un compte : l'invitation qu'il a acceptée et toute invitation adressée à son numéro.
   * Celles qu'il a envoyées à d'autres numéros restent. → nombre supprimé
   */
  destroyAllFor(input: { userId: number; contact: string | null }): Promise<number>
  markAccepted(input: { id: number; userId: number; at: Date }): Promise<boolean>
}
