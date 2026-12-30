import type { ReferralModel } from "#contracts/identity/referrals.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { colleagueInvite, inviteLink } from "../classroom/colleague-invitation.ts"

export default (router: Router): void => {
  router.get("/api/teachers/invite", roles("teacher"), async (c) => {
    const invite = await colleagueInvite(c.var.actor)
    return c.json<ReferralModel>({
      invite: invite && {
        schoolName: invite.schoolName,
        schoolLink: inviteLink(c, invite.schoolToken),
        sponsorLink: inviteLink(c, invite.referralToken),
        referredCount: invite.referredCount,
      },
    })
  })
}
