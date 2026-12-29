import { RevisionCampaignInput } from "@lnclass/domain/catalog/dtos/revision-campaign-input"
import { ManageContentPolicy } from "@lnclass/domain/catalog/policies/manage-content-policy"
import { ReplaceRevisionCampaignDestination } from "@lnclass/domain/catalog/use-cases/replace-revision-campaign-destination"
import { systemClock } from "@lnclass/domain/shared/clock"
import { RevisionCampaignDestinationBody } from "#contracts/teams/revision-campaign-destinations.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { RevisionCampaignRepository } from "#server/infrastructure/catalog/repositories/revision-campaign-repository.ts"

export default (router: Router): void => {
  /** « Remplacer le lien » : une invitation mal formée garde le groupe actif, avec l'erreur sur le champ. */
  router.on(["PATCH", "PUT"], "/api/teams/revision-campaigns/:public_id/whatsapp", team(), async (c) => {
    const publicId = c.req.param("public_id")
    const { whatsapp_url = "" } = await readJson(c, RevisionCampaignDestinationBody)
    const result = await new ReplaceRevisionCampaignDestination({
      campaigns: new RevisionCampaignRepository(),
      policy: new ManageContentPolicy(),
      clock: systemClock,
    }).call({ actor: c.var.actor, publicId, whatsappUrl: whatsapp_url })
    const notice = t("teams.revision_campaign_destinations.update.done")
    return sendResult(c, result, () => redirectTo(c, `/teams/revision-campaigns/${publicId}/edit`, { notice }), {
      modelKey: RevisionCampaignInput.modelKey,
    })
  })
}
