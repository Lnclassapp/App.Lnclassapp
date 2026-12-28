import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import { isBlank } from "../../identity/validation.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import { Account, type LostReason } from "../entities/account.ts"
import { Stage, type TypeableStage } from "../entities/stage.ts"
import { isOneOf } from "../one-of.ts"
import type { ManageCrmPolicy } from "../policies/manage-crm-policy.ts"
import type { AccountRepositoryPort } from "../ports/account-repository-port.ts"

type Dependencies = {
  accounts: AccountRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: ManageCrmPolicy
  clock: Clock
}
type Choice = { stage: TypeableStage; lostReason: LostReason | null }

/** Le motif n'est gardé que pour « Perdue », où il est obligatoire. */
const choose = (stage: string | null, lostReason: string | null): Result<Choice> => {
  if (!isOneOf(Stage.TYPEABLE, stage)) return failure("invalid", { stage: ["inclusion"] })
  if (stage !== "lost") return success({ stage, lostReason: null })
  if (isBlank(lostReason)) return failure("invalid", { lost_reason: ["blank"] })
  if (!isOneOf(Account.LOST_REASONS, lostReason)) return failure("invalid", { lost_reason: ["inclusion"] })
  return success({ stage, lostReason })
}

export class SetStage {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** La même étape n'écrit rien. → forbidden, invalid (stage, lost_reason) */
  async call(input: { actor: Actor | null; schoolId: number; stage: string | null; lostReason: string | null }): Promise<Result<Account>> {
    const { actor, schoolId } = input
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    const choice = choose(input.stage, input.lostReason)
    if (!choice.ok) return choice

    const { stage, lostReason } = choice.value
    const current = (await this.#deps.accounts.findBySchoolId({ schoolId })) ?? Account.blank(schoolId)
    if (current.stage === stage && current.lostReason === lostReason) return success(current)

    return this.#deps.transaction.call(() => this.#change(allowed.value, current, choice.value))
  }

  async #change(actor: Actor, current: Account, { stage, lostReason }: Choice): Promise<Result<Account>> {
    const at = this.#deps.clock.now()
    const saved = await this.#deps.accounts.save({ account: current.with({ stage, lostReason, stageChangedAt: at }) })
    if (!saved.ok) return saved

    await this.#deps.auditLog.record({
      action: "crm.stage_changed",
      actorId: actor.userId,
      at,
      subjectType: "School",
      subjectId: current.schoolId,
      metadata: { from: current.stage, to: stage, lost_reason: lostReason },
    })
    return saved
  }
}
