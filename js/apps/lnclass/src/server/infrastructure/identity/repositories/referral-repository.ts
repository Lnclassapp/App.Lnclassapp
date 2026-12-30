import { db, isUniqueViolation, transaction } from "@lnclass/db"
import type { ReferralRepositoryPort, ReferralSource, Referrer } from "@lnclass/domain/identity/ports/referral-repository-port"
import { failure, type Result, success } from "@lnclass/domain/shared/result"

export class ReferralRepository implements ReferralRepositoryPort {
  async findReferrer({ token }: { token: string }): Promise<Referrer | null> {
    const row = await db()
      .selectFrom("teacher_profiles")
      .leftJoin("teacher_schools", (join) =>
        join.onRef("teacher_schools.teacher_id", "=", "teacher_profiles.user_id").on("teacher_schools.primary", "=", true),
      )
      .leftJoin("schools", "schools.id", "teacher_schools.school_id")
      .select(["teacher_profiles.user_id", "teacher_schools.school_id", "schools.status"])
      .where("teacher_profiles.referral_token", "=", token)
      .executeTakeFirst()
    return row ? { userId: row.user_id, schoolId: row.school_id, schoolActive: row.status === "active" } : null
  }

  async referralTokenFor({ userId }: { userId: number }): Promise<string | null> {
    const row = await db().selectFrom("teacher_profiles").select("referral_token").where("user_id", "=", userId).executeTakeFirst()
    return row?.referral_token ?? null
  }

  /** Point de sauvegarde : un filleul déjà parrainé devient conflict sans casser la transaction du use case. */
  async recordReferral(input: {
    referrerId: number | null
    refereeId: number
    schoolId: number | null
    source: ReferralSource
    at: Date
  }): Promise<Result> {
    const { referrerId, refereeId, schoolId, source, at } = input
    if (referrerId === null || schoolId === null) throw new RangeError("un parrainage exige un parrain et un établissement")
    try {
      await transaction(
        () =>
          db()
            .insertInto("referrals")
            .values({ referrer_id: referrerId, referee_id: refereeId, school_id: schoolId, source, created_at: at })
            .execute(),
        { requiresNew: true },
      )
      return success()
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      return failure("conflict")
    }
  }

  async recordShare({ userId, channel, at }: { userId: number; channel: string; at: Date }): Promise<Result> {
    await db().insertInto("referral_shares").values({ user_id: userId, channel, created_at: at }).execute()
    return success()
  }
}
