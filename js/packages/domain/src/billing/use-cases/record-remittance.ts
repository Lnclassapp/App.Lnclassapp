import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { RemittanceInput } from "../dtos/remittance-input.ts"
import type { Remittance } from "../entities/remittance.ts"
import type { ManageBillingPolicy } from "../policies/manage-billing-policy.ts"
import type { RelayPointRepositoryPort } from "../ports/relay-point-repository-port.ts"
import type { RemittanceRepositoryPort } from "../ports/remittance-repository-port.ts"

type Dependencies = {
  remittances: RemittanceRepositoryPort
  relayPoints: RelayPointRepositoryPort
  auditLog: AuditLogPort
  eventLog: EventLogPort
  transaction: TransactionPort
  policy: ManageBillingPolicy
  clock: Clock
}

/** L'équipe saisit le versement d'un point relais ; une erreur se corrige par un versement négatif avec motif (ADR-0126 §4.7). */
export class RecordRemittance {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden, invalid */
  async call({ actor, dto }: { actor: Actor | null; dto: RemittanceInput }): Promise<Result<Remittance>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!dto.isValid || dto.amount === null) return failure("invalid", dto.errors.toRecord())

    const relayPoint = await this.#deps.relayPoints.find({ publicId: dto.relayPointPublicId ?? "" })
    if (relayPoint === null || relayPoint.id === null) return failure("invalid", { relay_point_public_id: ["blank"] })

    const { id: relayPointId } = relayPoint
    const { amount: amountXof } = dto
    return this.#deps.transaction.call(() => this.#store(allowed.value, dto, relayPointId, amountXof))
  }

  async #store(actor: Actor, dto: RemittanceInput, relayPointId: number, amountXof: number): Promise<Result<Remittance>> {
    const at = this.#deps.clock.now()
    const recorded = await this.#deps.remittances.record({
      relayPointId,
      amountXof,
      receivedAt: dto.receivedAt ?? at,
      reference: dto.reference,
      reason: dto.reason,
      recordedById: actor.userId,
    })
    if (!recorded.ok) return recorded

    const remittance = recorded.value
    await this.#deps.auditLog.record({
      action: "billing.remittance_recorded",
      actorId: actor.userId,
      at,
      subjectType: "Remittance",
      subjectId: remittance.id,
      metadata: {
        relay_point_id: remittance.relayPointId,
        amount_xof: remittance.amountXof,
        reference: remittance.reference,
        reason: remittance.reason,
      },
    })
    await this.#deps.eventLog.record({
      event: new Event({
        name: "remittance_recorded",
        userId: actor.userId,
        role: "team",
        occurredAt: at,
        dedupKey: `remit:${remittance.id ?? ""}`,
        properties: { amount_xof: remittance.amountXof },
      }),
    })
    return recorded
  }
}
