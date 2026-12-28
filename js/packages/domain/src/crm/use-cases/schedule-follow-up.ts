import type { Actor } from "../../identity/entities/actor.ts"
import { squish } from "../../identity/validation.ts"
import type { CalendarDate } from "../../shared/calendar-date.ts"
import { failure, type Result } from "../../shared/result.ts"
import { FollowUp } from "../entities/follow-up.ts"
import type { ManageCrmPolicy } from "../policies/manage-crm-policy.ts"
import type { FollowUpRepositoryPort } from "../ports/follow-up-repository-port.ts"
import { type AssignableMembers, isAssignable } from "./assignable-members.ts"

type Dependencies = { followUps: FollowUpRepositoryPort; policy: ManageCrmPolicy; assignable: AssignableMembers }
type Input = {
  actor: Actor | null
  schoolId: number
  assigneeId: number | null
  dueOn: CalendarDate | null
  reason: string | null
}

export class ScheduleFollowUp {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden, invalid (reason, due_on, assignee_id) */
  async call({ actor, schoolId, assigneeId, dueOn, reason: typed }: Input): Promise<Result<FollowUp>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed

    const reason = squish(typed ?? "")
    const errors: Record<string, string[]> = {}
    if (reason === "") errors.reason = ["blank"]
    else if ([...reason].length > FollowUp.REASON_MAX) errors.reason = ["too_long"]
    if (dueOn === null) errors.due_on = ["blank"]
    if (!(await isAssignable(this.#deps.assignable, assigneeId))) errors.assignee_id = ["invalid"]
    if (dueOn === null || assigneeId === null || Object.keys(errors).length > 0) return failure("invalid", errors)

    return this.#deps.followUps.create({
      followUp: new FollowUp({
        publicId: null,
        schoolId,
        assigneeId,
        dueOn,
        reason,
        status: "open",
        doneAt: null,
        doneById: null,
        createdById: allowed.value.userId,
        interactionId: null,
      }),
    })
  }
}
