import { InviteColleaguePolicy } from "@lnclass/domain/identity/policies/invite-colleague-policy"
import { RecordReferralShare } from "@lnclass/domain/identity/use-cases/record-referral-share"
import { systemClock } from "@lnclass/domain/shared/clock"
import { ReferralShareBody } from "#contracts/identity/referral-shares.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { HOUR_MS, perAccount, rateLimit } from "#server/http/rate-limit.ts"
import { forbidden } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { ReferralRepository } from "#server/infrastructure/identity/repositories/referral-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"

/** Anti-bourrage des compteurs : 30 partages par heure et par compte. */
const limitShares = rateLimit({
  to: 30,
  withinMs: HOUR_MS,
  scope: "identity/referral_shares",
  name: "referral_shares",
  by: perAccount,
})

export default (router: Router): void => {
  // Un enseignant en attente reçoit le 403 de la policy, pas le renvoi à l'écran d'attente.
  router.post("/api/teachers/invite/shares", signedIn({ pending: true }), limitShares, async (c) => {
    const { channel } = await readJson(c, ReferralShareBody)
    const record = new RecordReferralShare({
      referrals: new ReferralRepository(),
      schools: new SchoolRepository(),
      policy: new InviteColleaguePolicy(),
      clock: systemClock,
      eventLog: new EventLogRepository(),
    })
    const result = await record.call({ actor: c.var.actor, channel: channel ?? "" })
    if (result.ok) return c.body(null, 204)
    return result.code === "invalid" ? c.body(null, 422) : forbidden(c)
  })
}
