import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { Result } from "../../shared/result.ts"
import type { ActivationCard } from "../entities/activation-card.ts"
import type { CardBatch } from "../entities/card-batch.ts"

/** Lots et cartes d'activation ; l'activation et l'annulation vérifient l'état de la carte. */
export interface CardRepositoryPort {
  /** Crée le lot et ses cartes remises (numéro et code uniques) ; le lot est rendu avec ses cartes. */
  createBatch(input: {
    relayPointId: number
    quantity: number
    unitPriceXof: number
    validUntil: CalendarDate
    createdById: number
    at: Date
  }): Promise<CardBatch>
  /** Par numéro croissant. */
  cardsOfBatch(input: { batchPublicId: string }): Promise<ActivationCard[]>
  /** code : normalisé. À appeler dans une transaction (SELECT … FOR UPDATE). */
  lockByCode(input: { code: string }): Promise<ActivationCard | null>
  /** conflict { base: ["card_used" | "already_subscribed"] } ou invalid { base: ["card_cancelled"] }. */
  activate(input: { cardId: number; studentId: number; schoolId: number | null; at: Date }): Promise<Result<ActivationCard>>
  /** Fin du dernier abonnement activé. */
  subscribedUntil(input: { studentId: number }): Promise<CalendarDate | null>
  findBySerial(input: { serial: number }): Promise<ActivationCard | null>
  /** conflict { base: ["card_activated" | "card_cancelled"] }. */
  cancel(input: { cardId: number; byId: number; reason: string; at: Date }): Promise<Result<ActivationCard>>
}
