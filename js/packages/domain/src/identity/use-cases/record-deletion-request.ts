import { type CalendarDate, toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { DeletionRequestInput } from "../dtos/deletion-request-input.ts"
import type { Actor } from "../entities/actor.ts"
import type { DeletionRequest } from "../entities/deletion-request.ts"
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

/** L'équipe enregistre une demande de suppression à sa réception ; le délai de 30 jours part de cette date (ADR-0036, amendement 2). */
export class RecordDeletionRequest {
  static readonly ALREADY_ANONYMIZED = { base: ["already_anonymized"] }
  static readonly ALREADY_PENDING = { base: ["already_pending"] }
  static readonly IN_FUTURE = { requested_on: ["in_future"] }

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** dto : la date de réception. → forbidden | not_found | conflict (anonymisé, déjà en attente) | invalid (date absente ou future) */
  async call({
    actor,
    targetPublicId,
    dto,
  }: {
    actor: Actor | null
    targetPublicId: string
    dto: DeletionRequestInput
  }): Promise<Result<DeletionRequest>> {
    const { users, deletionRequests, policy, transaction, clock } = this.#deps
    const target = await users.findByPublicId({ publicId: targetPublicId })
    if (!target) return failure("not_found")

    const allowed = policy.call({ actor, target })
    if (!allowed.ok) return allowed
    if (target.isAnonymized) return failure("conflict", RecordDeletionRequest.ALREADY_ANONYMIZED)

    const now = clock.now()
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())
    const requestedOn = present(dto.requestedOn)
    if (requestedOn > toCalendarDate(now)) return failure("invalid", RecordDeletionRequest.IN_FUTURE)
    if (await deletionRequests.pendingFor({ userId: target.id })) return failure("conflict", RecordDeletionRequest.ALREADY_PENDING)

    return transaction.call(() => this.#record(present(actor).userId, target.id, requestedOn, now))
  }

  async #record(actorId: number, userId: number, requestedOn: CalendarDate, now: Date): Promise<Result<DeletionRequest>> {
    const recorded = await this.#deps.deletionRequests.record({ userId, requestedOn, recordedById: actorId, at: now })
    if (!recorded.ok) return recorded

    await this.#deps.auditLog.record({
      action: "user.deletion_requested",
      actorId,
      at: now,
      subjectType: "User",
      subjectId: userId,
      metadata: { requested_on: requestedOn },
    })
    return recorded
  }
}
