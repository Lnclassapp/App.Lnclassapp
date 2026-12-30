import { db } from "@lnclass/db"
import type { InviteLinkChannel } from "@lnclass/domain/identity/ports/invite-link-repository-port"
import { TeacherSchools } from "@lnclass/domain/school/entities/teacher-schools"
import { ReferralQuery } from "#server/infrastructure/identity/queries/referral-query.ts"
import { InviteLinkRepository } from "#server/infrastructure/identity/repositories/invite-link-repository.ts"

/**
 * sponsor : le lien de parrainage d'un collègue, sans établissement (ADR-0094 §11), il sert à inscrire, pas à rejoindre. Un
 * établissement qui a retiré l'enseignant rend confirm, comme un autre : le refus n'arrive qu'au POST, neutre (ADR-0071).
 */
export type InviteJoinState = "confirm" | "already" | "limit" | "invalid" | "sponsor"
/** inviter : le nom du collègue, sinon null. */
export type InviteJoinQueryRow = {
  state: InviteJoinState
  schoolPublicId: string | null
  schoolName: string | null
  drenaName: string | null
  channel: InviteLinkChannel | null
  inviter: string | null
}

const INVALID: InviteJoinQueryRow = {
  state: "invalid",
  schoolPublicId: null,
  schoolName: null,
  drenaName: null,
  channel: null,
  inviter: null,
}

/** Ce que la page « Rejoindre un établissement » dit d'un lien d'invitation à un enseignant connecté. */
export class InviteJoinQuery {
  /** token : tel que reçu dans l'adresse. */
  async call({ token, teacherId }: { token: string; teacherId: number }): Promise<InviteJoinQueryRow> {
    const link = await new InviteLinkRepository().resolve({ token })
    if (!link?.isValid) return INVALID
    if (link.sponsor) return { ...INVALID, state: "sponsor" }

    // Un lien valide désigne un établissement actif (InviteLink).
    const { schoolId, channel, referrerId } = link
    const school = await db()
      .selectFrom("schools")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .where("schools.id", "=", schoolId)
      .select(["schools.public_id as schoolPublicId", "schools.name as schoolName", "drenas.name as drenaName"])
      .executeTakeFirst()
    return {
      ...INVALID,
      ...school,
      state: await stateOf(teacherId, schoolId),
      channel,
      inviter: referrerId === null ? null : await new ReferralQuery().referrerName({ userId: referrerId }),
    }
  }
}

async function stateOf(teacherId: number, schoolId: number | null): Promise<InviteJoinState> {
  const attached = await db().selectFrom("teacher_schools").where("teacher_id", "=", teacherId).select("school_id").execute()
  if (attached.some((row) => row.school_id === schoolId)) return "already"
  return attached.length >= TeacherSchools.MAX ? "limit" : "confirm"
}
