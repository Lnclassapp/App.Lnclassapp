import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { ActivationCard } from "../entities/activation-card.ts"
import type { ManageBillingPolicy } from "../policies/manage-billing-policy.ts"
import type { CardRepositoryPort } from "../ports/card-repository-port.ts"

type Dependencies = { cards: CardRepositoryPort; auditLog: AuditLogPort; policy: ManageBillingPolicy; clock: Clock }

/** L'équipe affiche la planche d'un lot ; chaque affichage est journalisé, jamais un code (ADR-0126 §4.2, §4.10). */
export class PrintCardBatch {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Les cartes par numéro. → forbidden, not_found (lot inconnu ou sans carte) */
  async call({ actor, batchPublicId }: { actor: Actor | null; batchPublicId: string }): Promise<Result<ActivationCard[]>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed

    const cards = await this.#deps.cards.cardsOfBatch({ batchPublicId })
    const [first] = cards
    if (first === undefined) return failure("not_found")

    await this.#deps.auditLog.record({
      action: "billing.card_batch_printed",
      actorId: allowed.value.userId,
      at: this.#deps.clock.now(),
      subjectType: "CardBatch",
      subjectId: first.batchId,
      metadata: { batch_public_id: batchPublicId, relay_point_id: first.relayPointId, quantity: cards.length },
    })
    return success(cards)
  }
}
