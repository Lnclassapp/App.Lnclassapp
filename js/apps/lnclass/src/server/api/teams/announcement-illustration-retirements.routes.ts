import { databaseTransaction } from "@lnclass/db"
import { ManageIllustrationsPolicy } from "@lnclass/domain/communication/policies/manage-illustrations-policy"
import { RetireIllustration } from "@lnclass/domain/communication/use-cases/retire-illustration"
import { systemClock } from "@lnclass/domain/shared/clock"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { IllustrationRepository } from "#server/infrastructure/communication/repositories/illustration-repository.ts"

export default (router: Router): void => {
  // Une illustration de base ou inconnue : 404 (AV-10). Les annonces qui portent l'illustration la gardent.
  router.post("/api/teams/announcement-illustrations/:public_id/retirement", team(), async (c) => {
    const retire = new RetireIllustration({
      illustrations: new IllustrationRepository(),
      transaction: databaseTransaction,
      policy: new ManageIllustrationsPolicy(),
      clock: systemClock,
    })
    const result = await retire.call({ actor: c.var.actor, publicId: c.req.param("public_id") })
    const notice = t("teams.announcement_illustration_retirements.create.retired")
    return sendResult(c, result, () => redirectTo(c, "/teams/announcement-illustrations", { notice }))
  })
}
