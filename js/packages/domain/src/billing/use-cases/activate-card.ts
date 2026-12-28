import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Failure, failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { ActivationCard } from "../entities/activation-card.ts"
import { ActivationCode } from "../entities/activation-code.ts"
import type { ActivateCardPolicy } from "../policies/activate-card-policy.ts"
import type { CardRepositoryPort } from "../ports/card-repository-port.ts"

type Dependencies = {
  cards: CardRepositoryPort
  /** L'école de la classe principale active de l'élève, ou null. */
  schools: { schoolIdOfStudent(input: { studentId: number }): Promise<number | null> }
  auditLog: AuditLogPort
  eventLog: EventLogPort
  transaction: TransactionPort
  policy: ActivateCardPolicy
  clock: Clock
}

const unknown = (): Failure => failure("invalid", { code: ["unknown"] })

/** Un élève active une carte avec son code ; la carte est verrouillée le temps de la décision (ADR-0126 §4.2, §4.3). */
export class ActivateCard {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * rawCode : tel que saisi (minuscules, espaces, tirets). → forbidden, invalid { code: ["unknown"] }, invalid
   * { base: ["card_cancelled"] }, conflict { base: ["card_used"] }, conflict { base: ["already_subscribed"], subscribed_until: [date] }
   */
  async call({ actor, rawCode }: { actor: Actor | null; rawCode: string | null }): Promise<Result<ActivationCard>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed

    const code = ActivationCode.normalize(rawCode)
    if (!ActivationCode.isWellFormed(code)) return unknown()

    return this.#deps.transaction.call(() => this.#activate(allowed.value, code))
  }

  async #activate(actor: Actor, code: string): Promise<Result<ActivationCard>> {
    const { cards, schools, auditLog, clock } = this.#deps
    const studentId = actor.userId
    const card = await cards.lockByCode({ code })
    if (card === null || card.id === null) return unknown()
    if (card.isActivated) return failure("conflict", { base: ["card_used"] })
    if (card.isCancelled) return failure("invalid", { base: ["card_cancelled"] })

    const subscribedUntil = await cards.subscribedUntil({ studentId })
    if (subscribedUntil !== null && card.validUntil !== null && subscribedUntil >= card.validUntil)
      return failure("conflict", { base: ["already_subscribed"], subscribed_until: [subscribedUntil] })

    const schoolId = await schools.schoolIdOfStudent({ studentId })
    const activated = await cards.activate({ cardId: card.id, studentId, schoolId, at: clock.now() })
    if (!activated.ok) return activated

    await auditLog.record({
      action: "billing.card_activated",
      actorId: studentId,
      at: clock.now(),
      subjectType: "ActivationCard",
      subjectId: card.id,
      metadata: { serial: card.serial, relay_point_id: card.relayPointId, school_id: schoolId },
    })
    await this.#recordEvent(actor, activated.value, schoolId)
    return activated
  }

  /** Montant figé sur la carte, jamais le tarif courant. Un échec du journal ne fait pas échouer le geste. */
  async #recordEvent(actor: Actor, card: ActivationCard, schoolId: number | null): Promise<void> {
    await this.#deps.eventLog.record({
      event: new Event({
        name: "card_activated",
        userId: actor.userId,
        role: "student",
        schoolId,
        occurredAt: this.#deps.clock.now(),
        dedupKey: `card:${card.publicId ?? ""}:on`,
        properties: { price_xof: card.priceXof },
      }),
    })
  }
}
