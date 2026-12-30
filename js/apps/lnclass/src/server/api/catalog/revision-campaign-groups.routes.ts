import type { RevisionCampaign } from "@lnclass/domain/catalog/entities/revision-campaign"
import { ResolveRevisionCampaign } from "@lnclass/domain/catalog/use-cases/resolve-revision-campaign"
import { GROUP_PLACEMENTS, GroupLinkQuery } from "#contracts/catalog/revision-campaign-groups.ts"
import { readQuery } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { notFound, redirectTo } from "#server/http/responses.ts"
import { RevisionCampaignRepository } from "#server/infrastructure/catalog/repositories/revision-campaign-repository.ts"
import { clickedJourney, recordRevisionEvent } from "./revision-journey.ts"

export default (router: Router): void => {
  /** « Rejoindre le groupe » : le groupe se relit à chaque clic ; un lien déjà imprimé ou partagé suit celui que l'équipe a mis à la place. */
  router.get("/api/r/:short_path/groupe", open(), async (c) => {
    const campaigns = new RevisionCampaignRepository()
    const result = await new ResolveRevisionCampaign({ campaigns }).call({ shortPath: c.req.param("short_path") })
    if (!result.ok || result.value.destinationUrl === null) return notFound(c)
    await recordClick(c, result.value)
    c.header("Cache-Control", "no-store")
    return redirectTo(c, result.value.destinationUrl)
  })
}

async function recordClick(c: AppContext, campaign: RevisionCampaign): Promise<void> {
  const journey = await clickedJourney(c, campaign)
  if (!journey) return
  const { from } = readQuery(c, GroupLinkQuery)
  const placement = GROUP_PLACEMENTS.find((known) => known === from) ?? "unknown"
  const { destinationId } = campaign
  const dedupKey = `${journey.journey_id}:${placement}:${destinationId}`
  await recordRevisionEvent("whatsapp_group_clicked", journey, dedupKey, { placement, destination_id: destinationId })
}
