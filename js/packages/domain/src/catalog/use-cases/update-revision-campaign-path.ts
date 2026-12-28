import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { RevisionCampaign } from "../entities/revision-campaign.ts"
import { RevisionShortPath } from "../entities/revision-short-path.ts"
import type { RevisionCampaignRepositoryPort } from "../ports/revision-campaign-repository-port.ts"
import { authorize, type TeamPolicy } from "./team-action.ts"

/** L'équipe change l'adresse courte d'une campagne jamais publiée. */
export class UpdateRevisionCampaignPath {
  readonly #deps: { campaigns: RevisionCampaignRepositoryPort; policy: TeamPolicy }

  constructor(deps: { campaigns: RevisionCampaignRepositoryPort; policy: TeamPolicy }) {
    this.#deps = deps
  }

  /** → la campagne | forbidden | not_found | invalid | conflict { short_path: ["taken" | "published"] } */
  async call(input: { actor: Actor | null; publicId: string; shortPath: string | null }): Promise<Result<RevisionCampaign>> {
    const { campaigns, policy } = this.#deps
    const allowed = authorize(policy, input.actor)
    if (!allowed.ok) return allowed

    const campaign = await campaigns.find({ publicId: input.publicId })
    if (campaign === null) return failure("not_found")
    if (!campaign.isPathEditable) return failure("conflict", { short_path: ["published"] })

    const path = RevisionShortPath.normalize(input.shortPath)
    const error = RevisionShortPath.error(path)
    if (error !== null) return failure("invalid", { short_path: [error] })
    if (path === campaign.shortPath) return success(campaign)

    return campaigns.updateShortPath({ id: campaign.id, shortPath: path })
  }
}
