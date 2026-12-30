import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { ActivationCard } from "@lnclass/domain/billing/entities/activation-card"
import { Offer } from "@lnclass/domain/billing/entities/offer"
import { afterEach, beforeEach, vi } from "vitest"
import { cardRepository } from "#server/api/billing/cards.ts"

/** travel_to : seule la date est figée, les minuteries de la base continuent. */
export const travelTo = (at: string): void => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(at) })
}

/** close_beta_for_this_test : ces écrans décrivent l'après-bêta (gratuit, bloqué, abonné). */
export function closeBeta(on: string | null = Offer.LAUNCH_ON): void {
  beforeEach(() => void Object.assign(Offer, { BETA_ENDS_ON: on }))
  afterEach(() => {
    Object.assign(Offer, { BETA_ENDS_ON: null })
    vi.useRealTimers()
  })
}

/** Une école, sa classe et un élève dans sa classe principale. */
export async function enrolled(studentId: number, name = "Collège Saint Michel") {
  const school = await create("schools", { name })
  const classroom = await create("classrooms", { school_id: school.id })
  await create("classroom_students", { classroom_id: classroom.id, student_id: studentId, primary: true })
  return school
}

export const cards = () => db().selectFrom("billing_activation_cards").selectAll()
export const cardOf = (id: number | null) => cards().where("id", "=", Number(id)).executeTakeFirstOrThrow()
export const audits = (action: string) => db().selectFrom("audit_events").selectAll().where("action", "=", action).orderBy("id").execute()

/** Les fixtures de Rails : la Boutique Awa, 20 cartes à 10 000 F (3 activées, 2 annulées, 15 remises) et 20 000 F versés. */
export async function boutiqueAwa() {
  const team = await create("users", { role: "team" })
  const awa = await create("billing_relay_points", {
    name: "Boutique Awa",
    location: "Près du marché",
    phone: "07 00 00 00 00",
    active: true,
  })
  const repository = cardRepository()
  const batch = await repository.createBatch({
    relayPointId: awa.id,
    quantity: 20,
    unitPriceXof: Offer.PRICE_XOF,
    validUntil: Offer.VALID_UNTIL,
    createdById: team.id,
    at: new Date("2026-11-09T08:00:00Z"),
  })
  const activated: ActivationCard[] = batch.cards.slice(0, 3)
  const cancelled: ActivationCard[] = batch.cards.slice(3, 5)
  for (const [index, card] of activated.entries())
    await repository.activate({
      cardId: Number(card.id),
      studentId: (await create("users")).id,
      schoolId: null,
      at: new Date(index < 2 ? "2026-11-12T14:00:00Z" : "2026-11-13T09:00:00Z"),
    })
  for (const card of cancelled)
    await repository.cancel({ cardId: Number(card.id), byId: team.id, reason: "perdue", at: new Date("2026-11-12T16:00:00Z") })
  const remit = (amount_xof: number, reference: string, reason: string | null = null, received_at = new Date("2026-11-12T10:00:00Z")) =>
    create("billing_remittances", { relay_point_id: awa.id, amount_xof, reference, reason, received_at, recorded_by_id: team.id })
  await remit(10_000, "WAVE-0001")
  await remit(10_000, "WAVE-0002")
  return { awa, batch, activated, cancelled, issued: batch.cards.slice(5), remit }
}
