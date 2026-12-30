import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { RevisionCampaignInput } from "../dtos/revision-campaign-input.ts"
import type { RevisionCampaign } from "../entities/revision-campaign.ts"
import { RevisionShortPath } from "../entities/revision-short-path.ts"
import type { RevisionCampaignRepositoryPort } from "../ports/revision-campaign-repository-port.ts"
import { authorize, type TeamPolicy } from "./team-action.ts"

/** L'équipe prépare une campagne sur une notion publiée ; sans adresse saisie, la suite r1, r2… */
export class CreateRevisionCampaign {
  readonly #deps: { campaigns: RevisionCampaignRepositoryPort; policy: TeamPolicy; clock: Clock }

  constructor(deps: { campaigns: RevisionCampaignRepositoryPort; policy: TeamPolicy; clock: Clock }) {
    this.#deps = deps
  }

  /** → la campagne | forbidden | invalid | conflict { short_path: ["taken"] } */
  async call({ actor, dto }: { actor: Actor | null; dto: RevisionCampaignInput }): Promise<Result<RevisionCampaign>> {
    const { campaigns, policy, clock } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const essentialId = await campaigns.publishableNotionId({ slug: dto.notion ?? "" })
    const { invite } = dto
    if (!dto.errors.empty || essentialId === null || invite === null) {
      return failure("invalid", { ...dto.errors.toRecord(), ...(essentialId === null && { notion: ["unavailable"] }) })
    }

    const shortPath = dto.shortPath || RevisionShortPath.nextAuto(await campaigns.autoShortPaths())
    return campaigns.create({ essentialId, shortPath, invite, authorId: allowed.value.userId, at: clock.now() })
  }
}
