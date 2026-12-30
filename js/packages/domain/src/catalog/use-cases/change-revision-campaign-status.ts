import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { RevisionCampaign } from "../entities/revision-campaign.ts"
import type { RevisionCampaignRepositoryPort } from "../ports/revision-campaign-repository-port.ts"
import { authorize, type TeamPolicy } from "./team-action.ts"

export type RevisionCampaignTarget = "active" | "closed"

const isTarget = (status: string): status is RevisionCampaignTarget => status === "active" || status === "closed"

/** L'équipe ouvre ou ferme une campagne ; la première ouverture date sa publication. */
export class ChangeRevisionCampaignStatus {
  readonly #deps: { campaigns: RevisionCampaignRepositoryPort; policy: TeamPolicy; clock: Clock }

  constructor(deps: { campaigns: RevisionCampaignRepositoryPort; policy: TeamPolicy; clock: Clock }) {
    this.#deps = deps
  }

  /** → la campagne | forbidden | not_found | conflict { base: ["unavailable"] }. Lève pour un autre état : erreur de programmation. */
  async call(input: { actor: Actor | null; publicId: string; status: string }): Promise<Result<RevisionCampaign>> {
    const { campaigns, policy, clock } = this.#deps
    const { actor, publicId, status } = input
    if (!isTarget(status)) throw new Error(`état inconnu : ${status}`)

    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const campaign = await campaigns.find({ publicId })
    if (campaign === null) return failure("not_found")
    if (status === "active" && !campaign.available) return failure("conflict", { base: ["unavailable"] })

    const publishedAt = status === "active" && campaign.publishedAt === null ? clock.now() : null
    return success(await campaigns.changeStatus({ id: campaign.id, status, publishedAt }))
  }
}
