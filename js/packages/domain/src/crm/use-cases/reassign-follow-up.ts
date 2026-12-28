import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { FollowUp } from "../entities/follow-up.ts"
import type { ManageCrmPolicy } from "../policies/manage-crm-policy.ts"
import type { FollowUpRepositoryPort } from "../ports/follow-up-repository-port.ts"
import { type AssignableMembers, isAssignable } from "./assignable-members.ts"

type Dependencies = {
  followUps: FollowUpRepositoryPort
  owners: { ownerId(input: { schoolId: number }): Promise<number | null> }
  policy: ManageCrmPolicy
  assignable: AssignableMembers
}

export class ReassignFollowUp {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Règle partagée avec les écrans, qui n'offrent « Réattribuer » qu'à qui le peut. */
  static isAllowed({ actor, ownerId }: { actor: Actor; ownerId: number | null }): boolean {
    return actor.teamRole === "admin" || (ownerId !== null && ownerId === actor.userId)
  }

  /** Une relance faite n'est plus à réattribuer. → forbidden, not_found, invalid (assignee_id) */
  async call(input: { actor: Actor | null; publicId: string; assigneeId: number | null }): Promise<Result<FollowUp>> {
    const { actor, publicId, assigneeId } = input
    const { followUps, owners, policy, assignable } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const followUp = await followUps.findByPublicId({ publicId })
    if (!followUp?.isOpen) return failure("not_found")

    const ownerId = await owners.ownerId({ schoolId: followUp.schoolId })
    if (!ReassignFollowUp.isAllowed({ actor: allowed.value, ownerId })) return failure("forbidden")
    if (assigneeId === null || !(await isAssignable(assignable, assigneeId))) return failure("invalid", { assignee_id: ["invalid"] })

    return followUps.reassign({ publicId, assigneeId })
  }
}
