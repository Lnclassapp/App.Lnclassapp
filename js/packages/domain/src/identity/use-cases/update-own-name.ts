import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { PersonNameInput } from "../dtos/person-name-input.ts"
import type { Actor } from "../entities/actor.ts"
import type { User } from "../entities/user.ts"
import type { UpdateSelfPolicy } from "../policies/update-self-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  users: UserRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: UpdateSelfPolicy
  clock: Clock
}

/** Chacun corrige son nom et ses prénoms ; l'ancien et le nouveau sont au journal (ADR-0037). */
export class UpdateOwnName {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** user : le compte de l'acteur. → forbidden | invalid */
  async call({ actor, user, dto, ip }: { actor: Actor | null; user: User; dto: PersonNameInput; ip: string | null }): Promise<Result> {
    const { policy, transaction } = this.#deps
    const allowed = policy.call({ actor, target: user })
    if (!allowed.ok) return allowed
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    // Rien ne change : aucune écriture, aucune trace.
    if (user.firstName === dto.firstName && user.lastName === dto.lastName) return success()

    return transaction.call(() => this.#store(user, { firstName: present(dto.firstName), lastName: present(dto.lastName) }, ip))
  }

  async #store(user: User, { firstName, lastName }: { firstName: string; lastName: string }, ip: string | null): Promise<Result> {
    const { users, auditLog, clock } = this.#deps
    const userId = user.id
    await users.updateName({ userId, firstName, lastName })
    await auditLog.record({
      action: "profile.name_changed",
      actorId: userId,
      at: clock.now(),
      subjectType: "User",
      subjectId: userId,
      metadata: {
        previous: { first_name: user.firstName, last_name: user.lastName },
        current: { first_name: firstName, last_name: lastName },
      },
      ip,
    })
    return success()
  }
}
