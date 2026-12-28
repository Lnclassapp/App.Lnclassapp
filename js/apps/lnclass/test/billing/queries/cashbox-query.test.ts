import { create, inRollback, nextNumber, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, expect, test } from "vitest"
import { CashboxQuery } from "#server/infrastructure/billing/queries/cashbox-query.ts"
import { statementsOf } from "../../analytics/queries/support.ts"

let drop = async () => {}
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const FRIDAY = new Date("2026-11-13T12:00:00Z")
const query = new CashboxQuery()

type Card = Parameters<typeof create<"billing_activation_cards">>[1]
const cards = async (count: number, given: Card) => {
  for (let n = 0; n < count; n++)
    await create("billing_activation_cards", {
      serial: nextNumber(),
      code: `code-${nextNumber()}`,
      price_xof: 10_000,
      state: "issued",
      ...given,
    })
}
const activated = async (count: number, at: string | Date, given: Card) => {
  for (let n = 0; n < count; n++)
    await cards(1, { state: "activated", student_id: (await create("users")).id, activated_at: new Date(at), ...given })
}

/** 20 cartes à 10 000 F (3 activées, 2 annulées, 15 en circulation) et 20 000 F versés : les données de référence de Rails. */
async function setup() {
  const relay = await create("billing_relay_points", { name: "Boutique Awa" })
  const team = await create("users", { role: "team" })
  const batch = await create("billing_card_batches", { relay_point_id: relay.id })
  const place = { relay_point_id: relay.id, batch_id: batch.id }
  await activated(2, "2026-11-12T14:00:00Z", place)
  await activated(1, "2026-11-13T09:00:00Z", place)
  await cards(2, { ...place, state: "cancelled", cancelled_at: new Date("2026-11-12T16:00:00Z"), cancelled_by_id: team.id })
  await cards(15, place)
  const remit = (amount_xof: number, reason: string | null = null) =>
    create("billing_remittances", { relay_point_id: relay.id, amount_xof, reason, recorded_by_id: team.id })
  await remit(10_000)
  await remit(10_000)
  const line = async () => (await query.call({ at: FRIDAY })).relays.find((row) => row.id === relay.id)
  return { relay, place, remit, line }
}
const check = (title: string, body: (context: Awaited<ReturnType<typeof setup>>) => Promise<void>) =>
  test(
    title,
    inRollback(async () => body(await setup())),
  )

check("le point relais doit 10 000 F et a 15 cartes en circulation", async ({ relay, line }) => {
  expect(await line()).toEqual({
    id: relay.id,
    publicId: relay.public_id,
    name: "Boutique Awa",
    issuedCount: 20,
    activatedCount: 3,
    cancelledCount: 2,
    inCirculation: 15,
    remittedXof: 20_000,
    dueXof: 10_000,
  })
})

check("un versement négatif ramène le total versé et le dû", async ({ remit, line }) => {
  await remit(10_000)
  expect((await line())?.remittedXof).toBe(30_000)
  await remit(-10_000, "erreur")
  expect(await line()).toMatchObject({ remittedXof: 20_000, dueXof: 10_000 })
})

check("le vendredi 13 : 400 F pour les 2 activations du jeudi, 1 activation dans la semaine en cours", async () => {
  const { lastWeek, currentWeekActivations } = await query.call({ at: FRIDAY })
  expect(lastWeek.week.startsOn).toBe("2026-11-06")
  expect(lastWeek).toMatchObject({
    lines: [{ name: "Boutique Awa", activations: 2, commissionXof: 400 }],
    totalActivations: 2,
    totalXof: 400,
  })
  expect(currentWeekActivations).toBe(1)
})

check("une semaine sans activation payante est vide ; les 8 semaines précédentes suivent", async () => {
  const { lastWeek, pastWeeks } = await query.call({ at: new Date("2026-11-27T09:00:00Z") })
  expect(lastWeek).toMatchObject({ lines: [], totalXof: 0 })
  expect(pastWeeks).toHaveLength(8)
  expect(pastWeeks[0]?.week.startsOn).toBe("2026-11-13")
  expect(pastWeeks[0]?.totalActivations).toBe(1)
})

check("les cartes offertes ne comptent ni dans le dû ni dans les commissions", async ({ place, line }) => {
  await activated(1, FRIDAY, { ...place, price_xof: 0 })
  expect(await line()).toMatchObject({ issuedCount: 21, activatedCount: 4, dueXof: 10_000 })
  expect((await query.call({ at: FRIDAY })).currentWeekActivations).toBe(1)
})

check("l'école cumule 1 000 F par carte payante activée par ses élèves, rien pour une carte offerte", async ({ place }) => {
  const school = await create("schools", { name: "Collège Saint Michel" })
  await activated(3, FRIDAY, { ...place, school_id: school.id })
  await activated(1, FRIDAY, { ...place, school_id: school.id, price_xof: 0 })
  expect((await query.call({ at: FRIDAY })).schools).toEqual([
    { id: school.id, name: "Collège Saint Michel", subscriptions: 3, commissionXof: 3_000 },
  ])
})

check("pas de requête par point relais, et tous sont proposés pour un versement, par nom", async () => {
  for (const name of ["Relais B", "Relais A"]) await create("billing_relay_points", { name })
  expect((await statementsOf(() => query.call({ at: FRIDAY }))).length).toBeLessThanOrEqual(8)
  expect((await query.relayPoints()).map((relay) => relay.name)).toEqual(["Boutique Awa", "Relais A", "Relais B"])
})
