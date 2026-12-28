import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import { squish } from "../../identity/validation.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { ActivationCard } from "../entities/activation-card.ts"
import type { ManageBillingPolicy } from "../policies/manage-billing-policy.ts"
import type { CardRepositoryPort } from "../ports/card-repository-port.ts"

type Dependencies = {
  cards: CardRepositoryPort
  auditLog: AuditLogPort
  eventLog: EventLogPort
  transaction: TransactionPort
  policy: ManageBillingPolicy
  clock: Clock
}

/** L'équipe annule une carte remise et non activée ; l'auteur, la date et le motif restent dans l'audit (ADR-0126 §4.3, §4.7). */
export class CancelCard {
  static readonly REASON_MAX = 200
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden, invalid (motif), not_found, conflict (activée ou déjà annulée) */
  async call(input: { actor: Actor | null; serial: number; reason: string | null }): Promise<Result<ActivationCard>> {
    const allowed = this.#deps.policy.call({ actor: input.actor })
    if (!allowed.ok) return allowed

    const reason = squish(input.reason ?? "")
    if (reason === "") return failure("invalid", { reason: ["blank"] })
    if ([...reason].length > CancelCard.REASON_MAX) return failure("invalid", { reason: ["too_long"] })

    const card = await this.#deps.cards.findBySerial({ serial: input.serial })
    if (card === null || card.id === null) return failure("not_found")

    const cardId = card.id
    return this.#deps.transaction.call(() => this.#cancel(allowed.value, card, cardId, reason))
  }

  async #cancel(actor: Actor, card: ActivationCard, cardId: number, reason: string): Promise<Result<ActivationCard>> {
    const at = this.#deps.clock.now()
    const cancelled = await this.#deps.cards.cancel({ cardId, byId: actor.userId, reason, at })
    if (!cancelled.ok) return cancelled

    await this.#deps.auditLog.record({
      action: "billing.card_cancelled",
      actorId: actor.userId,
      at,
      subjectType: "ActivationCard",
      subjectId: cardId,
      metadata: { serial: card.serial, reason, relay_point_id: card.relayPointId },
    })
    await this.#recordEvent(actor, card, at)
    return cancelled
  }

  /** Seulement si la carte était activée : une carte jamais activée n'a pas compté dans le revenu. */
  async #recordEvent(actor: Actor, card: ActivationCard, at: Date): Promise<void> {
    if (!card.isActivated) return

    await this.#deps.eventLog.record({
      event: new Event({
        name: "card_cancelled",
        userId: actor.userId,
        role: "team",
        schoolId: card.schoolId,
        occurredAt: at,
        dedupKey: `card:${card.publicId ?? ""}:off`,
        properties: { price_xof: card.priceXof },
      }),
    })
  }
}
