import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import { Account } from "../entities/account.ts"
import type { ManageCrmPolicy } from "../policies/manage-crm-policy.ts"
import type { AccountRepositoryPort } from "../ports/account-repository-port.ts"
import { type AssignableMembers, isAssignable } from "./assignable-members.ts"

type Dependencies = {
  accounts: AccountRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: ManageCrmPolicy
  assignable: AssignableMembers
  clock: Clock
}

export class AssignOwner {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** ownerId null : plus de responsable. Le même responsable n'écrit rien. → forbidden, invalid (owner_id) */
  async call(input: { actor: Actor | null; schoolId: number; ownerId: number | null }): Promise<Result<Account>> {
    const { actor, schoolId, ownerId } = input
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    if (ownerId !== null && !(await isAssignable(this.#deps.assignable, ownerId))) return failure("invalid", { owner_id: ["invalid"] })

    const current = (await this.#deps.accounts.findBySchoolId({ schoolId })) ?? Account.blank(schoolId)
    if (current.ownerId === ownerId) return success(current)

    return this.#deps.transaction.call(() => this.#change(allowed.value, current, ownerId))
  }

  async #change(actor: Actor, current: Account, ownerId: number | null): Promise<Result<Account>> {
    const saved = await this.#deps.accounts.save({ account: current.with({ ownerId }) })
    if (!saved.ok) return saved

    await this.#deps.auditLog.record({
      action: "crm.owner_changed",
      actorId: actor.userId,
      at: this.#deps.clock.now(),
      subjectType: "School",
      subjectId: current.schoolId,
      metadata: { from: current.ownerId, to: ownerId },
    })
    return saved
  }
}
