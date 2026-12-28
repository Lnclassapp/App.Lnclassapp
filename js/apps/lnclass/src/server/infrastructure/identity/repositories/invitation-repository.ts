import { db, type InvitationsTable, isUniqueViolation, transaction } from "@lnclass/db"
import { Invitation, type InvitationKind } from "@lnclass/domain/identity/entities/invitation"
import type { InvitationRepositoryPort } from "@lnclass/domain/identity/ports/invitation-repository-port"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"

export class InvitationRepository implements InvitationRepositoryPort {
  /** Point de sauvegarde : l'index unique refusé n'invalide pas la transaction du use case. */
  async create(input: {
    kind: InvitationKind
    contact: string
    teamRole: string | null
    invitedById: number | null
    tokenDigest: string
    expiresAt: Date
    schoolId?: number | null
    position?: string | null
  }): Promise<Result<Invitation>> {
    const now = new Date()
    const values = {
      kind: input.kind,
      contact: input.contact,
      team_role: input.teamRole,
      invited_by_id: input.invitedById,
      token_digest: input.tokenDigest,
      expires_at: input.expiresAt,
      school_id: input.schoolId ?? null,
      position: input.position ?? null,
      created_at: now,
      updated_at: now,
    }
    try {
      const row = await transaction(() => db().insertInto("invitations").values(values).returningAll().executeTakeFirstOrThrow(), {
        requiresNew: true,
      })
      return success(toEntity(row))
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      return failure("conflict", { contact: ["already_invited"] })
    }
  }

  async findByTokenDigest({ tokenDigest }: { tokenDigest: string }): Promise<Invitation | null> {
    const row = await db().selectFrom("invitations").selectAll().where("token_digest", "=", tokenDigest).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  async revokeExpired({ kind, contact, at }: { kind: InvitationKind; contact: string; at: Date }): Promise<number> {
    const revoked = await db()
      .updateTable("invitations")
      .set({ revoked_at: at, updated_at: at })
      .where("kind", "=", kind)
      .where("contact", "=", contact)
      .where("accepted_at", "is", null)
      .where("revoked_at", "is", null)
      .where("expires_at", "<=", at)
      .executeTakeFirst()
    return Number(revoked.numUpdatedRows)
  }

  async destroyAllFor({ userId, contact }: { userId: number; contact: string | null }): Promise<number> {
    const deleted = await db()
      .deleteFrom("invitations")
      .where((eb) => eb.or([eb("accepted_user_id", "=", userId), ...(contact === null ? [] : [eb("contact", "=", contact)])]))
      .executeTakeFirst()
    return Number(deleted.numDeletedRows)
  }

  async markAccepted({ id, userId, at }: { id: number; userId: number; at: Date }): Promise<boolean> {
    await acceptInvitation({ id, userId, at })
    return true
  }
}

export const acceptInvitation = async ({ id, userId, at }: { id: number; userId: number; at: Date }): Promise<void> => {
  await db().updateTable("invitations").set({ accepted_at: at, accepted_user_id: userId, updated_at: at }).where("id", "=", id).execute()
}

const toEntity = (row: Selectable<InvitationsTable>): Invitation =>
  new Invitation({
    id: row.id,
    kind: row.kind,
    contact: row.contact,
    teamRole: row.team_role,
    schoolId: row.school_id,
    position: row.position,
    invitedById: row.invited_by_id,
    expiresAt: row.expires_at,
    acceptedAt: row.accepted_at,
    acceptedUserId: row.accepted_user_id,
    revokedAt: row.revoked_at,
  })
