import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { InviteColleaguePolicy } from "@lnclass/domain/identity/policies/invite-colleague-policy"
import { baseUrl } from "#server/http/client.ts"
import type { AppContext } from "#server/http/env.ts"
import { ReferralQuery, type ReferralQueryRow } from "#server/infrastructure/identity/queries/referral-query.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"

/** colleague_invite : les deux liens de l'enseignant et son compteur ; null s'il ne peut pas inviter. */
export async function colleagueInvite(actor: Actor): Promise<ReferralQueryRow | null> {
  const { userId, schoolId } = actor
  const school = schoolId === null ? null : await new SchoolRepository().findById({ id: schoolId })
  if (!new InviteColleaguePolicy().call({ actor, school }).ok) return null
  return new ReferralQuery().call({ teacherId: userId, schoolId })
}

/** teacher_invite_link_url */
export const inviteLink = (c: AppContext, token: string): string => `${baseUrl(c)}/i/${token}`
