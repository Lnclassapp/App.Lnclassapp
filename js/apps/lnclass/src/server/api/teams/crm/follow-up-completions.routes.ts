import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import { CompleteFollowUp } from "@lnclass/domain/crm/use-cases/complete-follow-up"
import { systemClock } from "@lnclass/domain/shared/clock"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, sendResult } from "#server/http/responses.ts"
import { FollowUpRepository } from "#server/infrastructure/crm/repositories/follow-up-repository.ts"
import { crmOnly } from "./base.ts"

/** « Faite » ; terminer une relance déjà faite est sans effet. */
export default (router: Router): void => {
  router.on(["PATCH", "PUT"], "/api/teams/follow-ups/:follow_up_public_id/completion", team(), crmOnly, async (c) => {
    const result = await new CompleteFollowUp({
      followUps: new FollowUpRepository(),
      policy: new ManageCrmPolicy(),
      clock: systemClock,
    }).call({ actor: c.var.actor, publicId: c.req.param("follow_up_public_id") })
    return sendResult(c, result, () => ({ flash: flashOf({ notice: t("teams.crm.follow_ups.complete.done") }) }))
  })
}
