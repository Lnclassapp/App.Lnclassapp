import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { ActivationCard } from "./activation-card.ts"

export type CardBatchFields = {
  id?: number | null
  publicId?: string | null
  relayPointId?: number | null
  quantity?: number
  unitPriceXof?: number
  validUntil?: CalendarDate | null
  createdById?: number | null
  createdAt?: Date | null
  cards?: readonly ActivationCard[]
}

/** Un lot de cartes créé pour un point relais, à un prix figé (0 = offert). */
export class CardBatch {
  static readonly MAX_QUANTITY = 200

  readonly id: number | null
  readonly publicId: string | null
  readonly relayPointId: number | null
  readonly quantity: number
  readonly unitPriceXof: number
  readonly validUntil: CalendarDate | null
  readonly createdById: number | null
  readonly createdAt: Date | null
  readonly cards: readonly ActivationCard[]

  constructor(fields: CardBatchFields) {
    this.id = fields.id ?? null
    this.publicId = fields.publicId ?? null
    this.relayPointId = fields.relayPointId ?? null
    this.quantity = fields.quantity ?? 0
    this.unitPriceXof = fields.unitPriceXof ?? 0
    this.validUntil = fields.validUntil ?? null
    this.createdById = fields.createdById ?? null
    this.createdAt = fields.createdAt ?? null
    this.cards = fields.cards ?? []
  }
}
