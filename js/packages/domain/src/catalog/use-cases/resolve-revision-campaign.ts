import { failure, type Result, success } from "../../shared/result.ts"
import type { RevisionCampaign } from "../entities/revision-campaign.ts"
import { RevisionShortPath } from "../entities/revision-short-path.ts"
import type { RevisionCampaignRepositoryPort } from "../ports/revision-campaign-repository-port.ts"

/** La campagne ouverte au public d'une adresse courte. */
export class ResolveRevisionCampaign {
  readonly #campaigns: RevisionCampaignRepositoryPort

  constructor({ campaigns }: { campaigns: RevisionCampaignRepositoryPort }) {
    this.#campaigns = campaigns
  }

  /** shortPath : l'adresse lue dans l'URL, toute casse. */
  async call({ shortPath }: { shortPath: string | null }): Promise<Result<RevisionCampaign>> {
    const path = RevisionShortPath.normalize(shortPath)
    if (!RevisionShortPath.FORMAT.test(path)) return failure("not_found")

    const campaign = await this.#campaigns.findByShortPath({ shortPath: path })
    return campaign?.isOpenToGuests && campaign.destinationUrl !== null ? success(campaign) : failure("not_found")
  }
}
