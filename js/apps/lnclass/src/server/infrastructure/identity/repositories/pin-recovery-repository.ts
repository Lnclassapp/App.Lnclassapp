import { db } from "@lnclass/db"
import { PinRecoveryCode } from "@lnclass/domain/identity/entities/pin-recovery-code"
import type { PinRecoveryRepositoryPort } from "@lnclass/domain/identity/ports/pin-recovery-repository-port"

export class PinRecoveryRepository implements PinRecoveryRepositoryPort {
  async issue(input: { userId: number; issuedById: number; codeDigest: string; expiresAt: Date; at: Date }): Promise<boolean> {
    const { userId, issuedById, codeDigest, expiresAt, at } = input
    // Deux demandes au même instant passent l'une après l'autre : le dernier code gagne.
    await db().selectFrom("users").select("id").where("id", "=", userId).forNoKeyUpdate().execute()
    await db()
      .updateTable("pin_recovery_codes")
      .set({ revoked_at: at })
      .where("user_id", "=", userId)
      .where("used_at", "is", null)
      .where("revoked_at", "is", null)
      .execute()
    await db()
      .insertInto("pin_recovery_codes")
      .values({ user_id: userId, issued_by_id: issuedById, code_digest: codeDigest, expires_at: expiresAt, created_at: at })
      .execute()
    return true
  }

  async activeFor({ userId }: { userId: number }): Promise<PinRecoveryCode | null> {
    const row = await db()
      .selectFrom("pin_recovery_codes")
      .selectAll()
      .where("user_id", "=", userId)
      .where("used_at", "is", null)
      .where("revoked_at", "is", null)
      .orderBy("id")
      .limit(1)
      .executeTakeFirst()
    if (!row) return null
    return new PinRecoveryCode({
      id: row.id,
      userId: row.user_id,
      codeDigest: row.code_digest,
      expiresAt: row.expires_at,
      failedAttempts: row.failed_attempts,
      usedAt: row.used_at,
      revokedAt: row.revoked_at,
    })
  }

  async recordFailure({ id, at }: { id: number; at: Date }): Promise<number> {
    await db()
      .updateTable("pin_recovery_codes")
      .set((eb) => ({ failed_attempts: eb("failed_attempts", "+", 1) }))
      .where("id", "=", id)
      .execute()
    await db()
      .updateTable("pin_recovery_codes")
      .set({ revoked_at: at })
      .where("id", "=", id)
      .where("revoked_at", "is", null)
      .where("failed_attempts", ">=", PinRecoveryCode.MAX_FAILED_ATTEMPTS)
      .execute()
    const code = db().selectFrom("pin_recovery_codes").select("failed_attempts").where("id", "=", id)
    return (await code.executeTakeFirstOrThrow()).failed_attempts
  }

  async consume({ id, at }: { id: number; at: Date }): Promise<boolean> {
    // Le compte d'abord, puis le code : le même ordre qu'issue, sans interblocage.
    const owner = db().selectFrom("pin_recovery_codes").select("user_id").where("id", "=", id)
    await db().selectFrom("users").select("id").where("id", "=", owner).forNoKeyUpdate().execute()
    const { numUpdatedRows } = await db()
      .updateTable("pin_recovery_codes")
      .set({ used_at: at })
      .where("id", "=", id)
      .where("used_at", "is", null)
      .where("revoked_at", "is", null)
      .executeTakeFirst()
    return Number(numUpdatedRows) === 1
  }

  async destroyAllFor({ userId }: { userId: number }): Promise<number> {
    const deleted = await db().deleteFrom("pin_recovery_codes").where("user_id", "=", userId).executeTakeFirst()
    return Number(deleted.numDeletedRows)
  }
}
