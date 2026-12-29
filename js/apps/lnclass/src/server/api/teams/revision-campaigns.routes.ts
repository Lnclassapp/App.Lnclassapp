import { RevisionCampaignInput } from "@lnclass/domain/catalog/dtos/revision-campaign-input"
import type { RevisionCampaign } from "@lnclass/domain/catalog/entities/revision-campaign"
import { RevisionShortPath } from "@lnclass/domain/catalog/entities/revision-short-path"
import { ManageContentPolicy } from "@lnclass/domain/catalog/policies/manage-content-policy"
import {
  ChangeRevisionCampaignStatus,
  type RevisionCampaignTarget,
} from "@lnclass/domain/catalog/use-cases/change-revision-campaign-status"
import { CreateRevisionCampaign } from "@lnclass/domain/catalog/use-cases/create-revision-campaign"
import { UpdateRevisionCampaignPath } from "@lnclass/domain/catalog/use-cases/update-revision-campaign-path"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { systemClock } from "@lnclass/domain/shared/clock"
import {
  type EditRevisionCampaignModel,
  type NewRevisionCampaignModel,
  RevisionCampaignBody,
  RevisionCampaignPathBody,
  type RevisionCampaignStatus,
  type RevisionCampaignsModel,
} from "#contracts/teams/revision-campaigns.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import { baseUrl, hostname, publicHost } from "#server/http/client.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { RevisionCampaignsQuery } from "#server/infrastructure/catalog/queries/revision-campaigns-query.ts"
import { RevisionCampaignRepository } from "#server/infrastructure/catalog/repositories/revision-campaign-repository.ts"

const TEXTS = "teams.revision_campaigns"
const LIST = "/api/teams/revision-campaigns"
const editPath = (publicId: string): string => `/teams/revision-campaigns/${publicId}/edit`
const dependencies = () => ({ campaigns: new RevisionCampaignRepository(), policy: new ManageContentPolicy(), clock: systemClock })
/** request.host : sans port. */
const hostOf = (c: AppContext): string => hostname(publicHost(c))

export default (router: Router): void => {
  router.get(LIST, team(), async (c) => {
    const campaigns = await new RevisionCampaignsQuery().call()
    return c.json<RevisionCampaignsModel>({
      host: hostOf(c),
      campaigns: campaigns.map((row) => ({ ...row, status: row.status as RevisionCampaignStatus })),
    })
  })

  router.get(`${LIST}/new`, team(), async (c) =>
    c.json<NewRevisionCampaignModel>({
      host: hostOf(c),
      nextShortPath: RevisionShortPath.nextAuto(await new RevisionCampaignRepository().autoShortPaths()),
      notionGroups: await new RevisionCampaignsQuery().notionOptions(),
    }),
  )

  router.post(LIST, team(), async (c) => {
    const { notion, short_path, whatsapp_url } = await readJson(c, RevisionCampaignBody)
    const dto = new RevisionCampaignInput({ notion, shortPath: short_path, whatsappUrl: whatsapp_url })
    const result = await new CreateRevisionCampaign(dependencies()).call({ actor: c.var.actor, dto })
    return sendResult(c, result, ({ publicId }) => redirectTo(c, editPath(publicId), { notice: t(`${TEXTS}.create.done`) }), { input: dto })
  })

  router.get(`${LIST}/:public_id/edit`, team(), async (c) => {
    const campaign = await new RevisionCampaignRepository().find({ publicId: c.req.param("public_id") })
    return campaign ? c.json(editModel(c, campaign)) : notFound(c)
  })

  // L'adresse courte, tant que la campagne n'a jamais été publiée. Publiée entre-temps : la page se relit, son adresse désormais figée.
  router.on(["PATCH", "PUT"], `${LIST}/:public_id`, team(), async (c) => {
    const publicId = c.req.param("public_id")
    const { short_path = "" } = await readJson(c, RevisionCampaignPathBody)
    const result = await new UpdateRevisionCampaignPath(dependencies()).call({ actor: c.var.actor, publicId, shortPath: short_path })
    const isFrozen = !result.ok && result.errors.short_path?.includes("published")
    return sendResult(c, result, () => redirectTo(c, editPath(publicId), { notice: t(`${TEXTS}.update.done`) }), {
      modelKey: RevisionCampaignInput.modelKey,
      ...(isFrozen && { extra: { refresh: true } }),
    })
  })

  router.patch(`${LIST}/:public_id/publish`, team(), (c) => changeStatus(c, c.var.actor, "active"))
  router.patch(`${LIST}/:public_id/close`, team(), (c) => changeStatus(c, c.var.actor, "closed"))
}

const editModel = (c: AppContext, campaign: RevisionCampaign): EditRevisionCampaignModel => ({
  publicId: campaign.publicId,
  shortPath: campaign.shortPath,
  status: campaign.status,
  notionName: campaign.notionName,
  courseName: campaign.courseName,
  levelName: campaign.levelName,
  host: hostOf(c),
  url: `${baseUrl(c)}/${campaign.shortPath}`,
  isPathEditable: campaign.isPathEditable,
  destinationUrl: campaign.destinationUrl,
})

/** Un refus revient à la fiche avec sa raison en notification. */
async function changeStatus(c: AppContext, actor: Actor, status: RevisionCampaignTarget): Promise<Response> {
  const publicId = c.req.param("public_id") ?? ""
  const result = await new ChangeRevisionCampaignStatus(dependencies()).call({ actor, publicId, status })
  const texts = `${TEXTS}.${status === "active" ? "publish" : "close"}`
  if (!result.ok && result.code !== "forbidden" && result.code !== "not_found")
    return redirectTo(c, editPath(publicId), { alert: t(`${texts}.unavailable`) })
  return sendResult(c, result, () => redirectTo(c, editPath(publicId), { notice: t(`${texts}.done`) }))
}
