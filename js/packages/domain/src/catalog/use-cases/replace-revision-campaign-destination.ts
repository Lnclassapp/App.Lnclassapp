import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { RevisionCampaign } from "../entities/revision-campaign.ts"
import { strip } from "../entities/ruby-text.ts"
import { WhatsappInvite } from "../entities/whatsapp-invite.ts"
import type { RevisionCampaignRepositoryPort } from "../ports/revision-campaign-repository-port.ts"
import { authorize, type TeamPolicy } from "./team-action.ts"

/** L'équipe change le groupe WhatsApp servi par une campagne. */
export class ReplaceRevisionCampaignDestination {
  readonly #deps: { campaigns: RevisionCampaignRepositoryPort; policy: TeamPolicy; clock: Clock }

  constructor(deps: { campaigns: RevisionCampaignRepositoryPort; policy: TeamPolicy; clock: Clock }) {
    this.#deps = deps
  }

  /** → la campagne | forbidden | not_found | invalid { whatsapp_url: ["blank" | "invalid"] } */
  async call(input: { actor: Actor | null; publicId: string; whatsappUrl: string | null }): Promise<Result<RevisionCampaign>> {
    const { campaigns, policy, clock } = this.#deps
    const allowed = authorize(policy, input.actor)
    if (!allowed.ok) return allowed

    const campaign = await campaigns.find({ publicId: input.publicId })
    if (campaign === null) return failure("not_found")

    const invite = WhatsappInvite.normalize(input.whatsappUrl)
    if (invite === null) return failure("invalid", { whatsapp_url: [strip(input.whatsappUrl ?? "") === "" ? "blank" : "invalid"] })
    if (invite === campaign.destinationUrl) return success(campaign)

    return success(await campaigns.addDestination({ id: campaign.id, invite, authorId: allowed.value.userId, at: clock.now() }))
  }
}
