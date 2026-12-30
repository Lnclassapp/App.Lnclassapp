import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { FollowUp } from "../entities/follow-up.ts"
import type { ManageCrmPolicy } from "../policies/manage-crm-policy.ts"
import type { FollowUpRepositoryPort } from "../ports/follow-up-repository-port.ts"

type Dependencies = { followUps: FollowUpRepositoryPort; policy: ManageCrmPolicy; clock: Clock }

export class CompleteFollowUp {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Une relance déjà faite est rendue telle quelle. → forbidden, not_found */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<FollowUp>> {
    const { followUps, policy, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const followUp = await followUps.findByPublicId({ publicId })
    if (followUp === null) return failure("not_found")
    if (!followUp.isOpen) return success(followUp)

    return followUps.complete({ publicId, byId: allowed.value.userId, at: clock.now() })
  }
}
