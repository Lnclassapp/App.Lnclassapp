import { db } from "@lnclass/db"
import { SessionState } from "@lnclass/domain/identity/entities/session-state"
import type { SessionRepositoryPort } from "@lnclass/domain/identity/ports/session-repository-port"
import { boundedPresence } from "./bounded-text.ts"

export class SessionRepository implements SessionRepositoryPort {
  async create(input: { userId: number; tokenDigest: string; ip: string | null; userAgent: string | null; at: Date }): Promise<number> {
    const { userId, tokenDigest, ip, userAgent, at } = input
    const row = await db()
      .insertInto("sessions")
      .values({
        user_id: userId,
        token_digest: tokenDigest,
        ip_address: boundedPresence(ip, 45),
        user_agent: boundedPresence(userAgent, 255),
        created_at: at,
        last_seen_at: at,
      })
      .returning("id")
      .executeTakeFirstOrThrow()
    return row.id
  }

  async findByTokenDigest({ tokenDigest }: { tokenDigest: string }): Promise<SessionState | null> {
    const row = await db()
      .selectFrom("sessions")
      .innerJoin("users", "users.id", "sessions.user_id")
      .leftJoin("totp_credentials", "totp_credentials.user_id", "sessions.user_id")
      .select([
        "sessions.id",
        "sessions.user_id",
        "users.role",
        "sessions.created_at",
        "sessions.last_seen_at",
        "sessions.second_factor_verified_at",
        "totp_credentials.confirmed_at",
        "sessions.current_school_id",
      ])
      .where("sessions.token_digest", "=", tokenDigest)
      .executeTakeFirst()
    if (!row) return null
    return new SessionState({
      id: row.id,
      userId: row.user_id,
      role: row.role,
      createdAt: row.created_at,
      lastSeenAt: row.last_seen_at,
      secondFactorVerifiedAt: row.second_factor_verified_at,
      secondFactorConfirmed: row.confirmed_at !== null,
      currentSchoolId: row.current_school_id,
    })
  }

  async setCurrentSchool({ id, schoolId }: { id: number; schoolId: number | null }): Promise<number> {
    const updated = await db().updateTable("sessions").set({ current_school_id: schoolId }).where("id", "=", id).executeTakeFirst()
    return Number(updated.numUpdatedRows)
  }

  async touch({ id, at }: { id: number; at: Date }): Promise<boolean> {
    await db().updateTable("sessions").set({ last_seen_at: at }).where("id", "=", id).execute()
    return true
  }

  async markSecondFactorVerified({ id, at }: { id: number; at: Date }): Promise<boolean> {
    await db().updateTable("sessions").set({ second_factor_verified_at: at, last_seen_at: at }).where("id", "=", id).execute()
    return true
  }

  async destroy({ id }: { id: number }): Promise<boolean> {
    await db().deleteFrom("sessions").where("id", "=", id).execute()
    return true
  }

  async destroyAllFor({ userId }: { userId: number }): Promise<number> {
    const deleted = await db().deleteFrom("sessions").where("user_id", "=", userId).executeTakeFirst()
    return Number(deleted.numDeletedRows)
  }

  async destroyAllExcept({ userId, keepId }: { userId: number; keepId: number }): Promise<number> {
    const deleted = await db().deleteFrom("sessions").where("user_id", "=", userId).where("id", "<>", keepId).executeTakeFirst()
    return Number(deleted.numDeletedRows)
  }
}
