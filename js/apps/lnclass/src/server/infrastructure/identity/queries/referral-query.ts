import { db } from "@lnclass/db"

/**
 * schoolToken : le lien « Inviter un collègue de mon établissement » (teacher_schools.invite_token de l'établissement courant) ;
 * referralToken : le lien de parrainage, sans établissement (ADR-0094 §11).
 */
export type ReferralQueryRow = { schoolName: string; schoolToken: string; referralToken: string; referredCount: number }

export class ReferralQuery {
  /** schoolId : l'établissement courant (actor.schoolId). null : non rattaché à cet établissement, ou sans profil. */
  async call({ teacherId, schoolId }: { teacherId: number; schoolId: number | null }): Promise<ReferralQueryRow | null> {
    if (schoolId === null) return null
    const links = await db()
      .selectFrom("teacher_schools")
      .innerJoin("schools", "schools.id", "teacher_schools.school_id")
      .innerJoin("teacher_profiles", "teacher_profiles.user_id", "teacher_schools.teacher_id")
      .where("teacher_schools.teacher_id", "=", teacherId)
      .where("teacher_schools.school_id", "=", schoolId)
      .limit(1)
      .select([
        "schools.name as schoolName",
        "teacher_schools.invite_token as schoolToken",
        "teacher_profiles.referral_token as referralToken",
      ])
      .executeTakeFirst()
    if (!links) return null

    const { referredCount } = await db()
      .selectFrom("referrals")
      .where("referrer_id", "=", teacherId)
      .select((eb) => eb.fn.countAll<number>().as("referredCount"))
      .executeTakeFirstOrThrow()
    return { ...links, referredCount }
  }

  /** Le prénom et le nom du collègue qui parraine, pour le bandeau de l'inscription. */
  async referrerName({ userId }: { userId: number | null }): Promise<string | null> {
    if (userId === null) return null
    const user = await db().selectFrom("users").where("id", "=", userId).select(["first_name", "last_name"]).executeTakeFirst()
    return user ? `${user.first_name} ${user.last_name}` : null
  }
}
