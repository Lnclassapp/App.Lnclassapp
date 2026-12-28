import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Actor } from "../entities/actor.ts"
import { DeletionRequest } from "../entities/deletion-request.ts"
import type { DeleteUserPolicy } from "../policies/delete-user-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { DeletionRequestRepositoryPort } from "../ports/deletion-request-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  users: UserRepositoryPort
  deletionRequests: DeletionRequestRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: DeleteUserPolicy
  clock: Clock
}

/** L'élève ou son parent se rétracte : l'équipe « admin » annule la demande en attente, au journal ; le compte reste. */
export class CancelDeletionRequest {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → la demande annulée | forbidden | not_found (compte inconnu, aucune demande en attente) */
  async call({ actor, targetPublicId }: { actor: Actor | null; targetPublicId: string }): Promise<Result<DeletionRequest>> {
    const target = await this.#deps.users.findByPublicId({ publicId: targetPublicId })
    if (!target) return failure("not_found")

    const allowed = this.#deps.policy.call({ actor, target })
    if (!allowed.ok) return allowed
    if (!(await this.#deps.deletionRequests.pendingFor({ userId: target.id }))) return failure("not_found")

    const now = this.#deps.clock.now()
    return this.#deps.transaction.call(() => this.#cancel(present(actor).userId, target.id, now))
  }

  /** Une annulation ou un traitement concurrent a déjà clos la demande : rien à annuler, rien au journal. */
  async #cancel(actorId: number, userId: number, now: Date): Promise<Result<DeletionRequest>> {
    const { deletionRequests, auditLog } = this.#deps
    const closed = await deletionRequests.close({ userId, status: DeletionRequest.CANCELLED, closedById: actorId, at: now })
    if (!closed) return failure("not_found")

    await auditLog.record({
      action: "user.deletion_request_cancelled",
      actorId,
      at: now,
      subjectType: "User",
      subjectId: userId,
      metadata: { requested_on: closed.requestedOn },
    })
    return success(closed)
  }
}
