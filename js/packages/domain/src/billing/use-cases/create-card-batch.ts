import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { CardBatchInput } from "../dtos/card-batch-input.ts"
import type { CardBatch } from "../entities/card-batch.ts"
import { Offer } from "../entities/offer.ts"
import type { ManageBillingPolicy } from "../policies/manage-billing-policy.ts"
import type { CardRepositoryPort } from "../ports/card-repository-port.ts"
import type { RelayPointRepositoryPort } from "../ports/relay-point-repository-port.ts"

type Dependencies = {
  cards: CardRepositoryPort
  relayPoints: RelayPointRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: ManageBillingPolicy
  clock: Clock
}

type Order = { relayPointId: number; quantity: number; unitPriceXof: number }

/** L'équipe crée un lot de cartes pour un point relais actif, valable jusqu'à la fin de l'offre (ADR-0126 §4.1, §4.8). */
export class CreateCardBatch {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden, invalid (saisie), not_found (point relais inconnu), invalid { base: ["inactive"] } (point relais désactivé) */
  async call(input: { actor: Actor | null; relayPointPublicId: string; dto: CardBatchInput }): Promise<Result<CardBatch>> {
    const { actor, relayPointPublicId, dto } = input
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!dto.isValid || dto.quantity === null || dto.unitPriceXof === null) return failure("invalid", dto.errors.toRecord())

    const relayPoint = await this.#deps.relayPoints.find({ publicId: relayPointPublicId })
    if (relayPoint === null || relayPoint.id === null) return failure("not_found")
    if (!relayPoint.active) return failure("invalid", { base: ["inactive"] })

    const order = { relayPointId: relayPoint.id, quantity: dto.quantity, unitPriceXof: dto.unitPriceXof }
    return this.#deps.transaction.call(() => this.#store(allowed.value, order))
  }

  async #store(actor: Actor, order: Order): Promise<Result<CardBatch>> {
    const { cards, auditLog, clock } = this.#deps
    const batch = await cards.createBatch({ ...order, validUntil: Offer.VALID_UNTIL, createdById: actor.userId, at: clock.now() })
    await auditLog.record({
      action: "billing.card_batch_created",
      actorId: actor.userId,
      at: clock.now(),
      subjectType: "CardBatch",
      subjectId: batch.id,
      metadata: { relay_point_id: order.relayPointId, quantity: order.quantity, unit_price_xof: order.unitPriceXof },
    })
    return success(batch)
  }
}
