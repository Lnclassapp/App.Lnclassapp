import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Actor } from "../entities/actor.ts"
import type { User } from "../entities/user.ts"
import type { ResetSecondFactorPolicy } from "../policies/reset-second-factor-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { SecondFactorRepositoryPort } from "../ports/second-factor-repository-port.ts"
import type { SessionRepositoryPort } from "../ports/session-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  users: UserRepositoryPort
  secondFactors: SecondFactorRepositoryPort
  sessions: SessionRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: ResetSecondFactorPolicy
  clock: Clock
}

/** Un admin réinitialise le second facteur d'un collègue ; ses sessions sont fermées (ADR-0031). */
export class ResetSecondFactor {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → le compte | forbidden (son propre compte, un compte hors équipe) | not_found */
  async call({ actor, targetPublicId }: { actor: Actor | null; targetPublicId: string }): Promise<Result<User>> {
    const { users, policy, transaction, clock } = this.#deps
    const target = await users.findByPublicId({ publicId: targetPublicId })
    if (!target) return failure("not_found")

    const allowed = policy.call({ actor, target })
    if (!allowed.ok) return allowed

    const now = clock.now()
    return transaction.call(async () => {
      await this.#reset(present(actor).userId, target.id, now)
      return success(target)
    })
  }

  async #reset(actorId: number, userId: number, now: Date): Promise<void> {
    const { secondFactors, sessions, auditLog } = this.#deps
    await secondFactors.reset({ userId })
    await sessions.destroyAllFor({ userId })
    await auditLog.record({ action: "totp.reset", actorId, at: now, subjectType: "User", subjectId: userId })
  }
}
