import { describe, expect, it } from "vitest"
import { ActivationCard } from "../../../src/billing/entities/activation-card.ts"
import { CardBatch } from "../../../src/billing/entities/card-batch.ts"
import { Offer } from "../../../src/billing/entities/offer.ts"
import { RelayPoint } from "../../../src/billing/entities/relay-point.ts"
import { Remittance } from "../../../src/billing/entities/remittance.ts"

describe("entités de la caisse", () => {
  it("l'offre porte les montants et dates de l'ADR", () => {
    expect(Offer).toMatchObject({
      PRICE_XOF: 10_000,
      VALID_UNTIL: "2027-07-31",
      LAUNCH_ON: "2026-11-09",
      FREE_DAYS: 7,
      RELAY_COMMISSION_XOF: 200,
      SCHOOL_COMMISSION_XOF: 1_000,
    })
  })

  it("une carte lit son état, son prix et ses libellés", () => {
    const card = new ActivationCard({ serial: 21, code: "K7QHM3XP9TRA", priceXof: 10_000, state: "issued" })
    expect([card.isIssued, card.isPaid, card.serialLabel, card.displayCode]).toEqual([true, true, "000021", "K7QH-M3XP-9TRA"])
    const offered = new ActivationCard({ state: "activated", priceXof: 0 })
    expect([offered.isActivated, offered.isPaid, offered.isIssued]).toEqual([true, false, false])
    expect(new ActivationCard({ state: "cancelled" }).isCancelled).toBe(true)
  })

  it("un versement négatif est une correction", () => {
    expect([-10_000, 10_000].map((amountXof) => new Remittance({ amountXof }).isCorrection)).toEqual([true, false])
  })

  it("un point relais, un lot ont des valeurs par défaut sûres", () => {
    const point = new RelayPoint({ name: "Awa" })
    expect([point.schoolIds, point.active, new CardBatch({ quantity: 2 }).cards]).toEqual([[], true, []])
  })
})
