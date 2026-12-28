import { inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import type { CardCancellationModel, RefusedCancellation } from "#contracts/teams/billing/card-cancellations.ts"
import cardCancellations from "#server/api/teams/billing/card-cancellations.routes.ts"
import { CashboxQuery } from "#server/infrastructure/billing/queries/cashbox-query.ts"
import { expectRights, signInAs, testApp, visitor, withDatabase } from "../../../../support/index.ts"
import { audits, boutiqueAwa, cardOf } from "../../billing/support.ts"

withDatabase()
testApp(cardCancellations)

const PATH = "/api/teams/cartes/annuler"
const UNKNOWN = "Aucune carte ne porte ce numéro."

async function setup() {
  const { awa, issued, activated, cancelled } = await boutiqueAwa()
  const team = await signInAs("team")
  const [given] = issued
  const [used] = activated
  const [lost] = cancelled
  if (!given || !used || !lost) throw new Error("cartes absentes")
  const lookup = (serial: string | number | null) =>
    team.get<CardCancellationModel>(`${PATH}?serial=${encodeURIComponent(String(serial ?? ""))}`)
  const cancel = (serial: string | number | null, reason = "perdue") =>
    team.post<RefusedCancellation>(PATH, { serial: String(serial ?? ""), reason })
  return { awa, given, used, lost, team, lookup, cancel }
}
const check = (title: string, body: (given: Awaited<ReturnType<typeof setup>>) => Promise<void>) =>
  test(
    title,
    inRollback(async () => body(await setup())),
  )

check("un enseignant, un élève et la direction reçoivent 403, un visiteur va à la connexion", async ({ given }) => {
  const refused = { visitor: 401, teacher: 403, student: 403, school_admin: 403 }
  await expectRights(`GET ${PATH}?serial=${given.serial}`, refused)
  await expectRights(`POST ${PATH}`, refused, { body: { serial: String(given.serial), reason: "perdue" } })
  expect(await visitor().get(PATH)).toMatchObject({ json: { redirect: "/login" } })
  expect((await cardOf(given.id)).state).toBe("issued")
})

check("une carte remise montre son numéro, son point relais et son état", async ({ given, lookup }) => {
  const reply = await lookup(given.serial)
  expect(reply.status).toBe(200)
  expect(reply.json).toEqual({
    card: {
      serial: given.serial,
      serialLabel: given.serialLabel,
      relayPointName: "Boutique Awa",
      state: "issued",
      cancelReason: null,
    },
    error: null,
  })
})

check("une carte activée ou annulée dit son état, l'annulée son motif", async ({ used, lost, lookup }) => {
  expect((await lookup(used.serial)).json.card).toMatchObject({ state: "activated" })
  expect((await lookup(lost.serial)).json.card).toMatchObject({ state: "cancelled", cancelReason: "perdue" })
})

check("un numéro inconnu, ou sans chiffre, répond 404 et le dit dans la page", async ({ lookup }) => {
  for (const serial of ["99999999", "abc"])
    expect(await lookup(serial)).toMatchObject({ status: 404, json: { card: null, error: UNKNOWN } })
})

check("sans numéro, la page n'a ni carte ni erreur", async ({ team, lookup }) => {
  for (const reply of [await team.get(PATH), await lookup("  ")])
    expect(reply).toMatchObject({ status: 200, json: { card: null, error: null } })
})

check("le numéro se tape aussi « N° 000021 », avec des espaces", async ({ given, lookup }) => {
  expect((await lookup(` N° ${given.serialLabel} `)).json.card?.serial).toBe(given.serial)
})

check("annuler avec un motif annule la carte et journalise l'auteur et le motif", async ({ given, team, cancel }) => {
  expect(await cancel(given.serial)).toMatchObject({
    status: 200,
    json: { redirect: "/teams/caisse", flash: { kind: "notice", message: `Carte N° ${given.serialLabel} annulée.` } },
  })
  expect(await cardOf(given.id)).toMatchObject({ state: "cancelled", cancel_reason: "perdue", cancelled_by_id: team.user.id })
  expect(await audits("billing.card_cancelled")).toMatchObject([{ actor_id: team.user.id, metadata: { reason: "perdue" } }])
})

check("un motif vide ou trop long est refusé, la carte reste remise", async ({ given, cancel }) => {
  for (const [reason, message] of [
    ["", "Indiquez le motif de l'annulation."],
    ["a".repeat(201), "Le motif compte 200 caractères au plus."],
  ] as const) {
    const reply = await cancel(given.serial, reason)
    expect(reply).toMatchObject({ status: 422, json: { errors: { base: [message] }, card: { state: "issued" } } })
  }
  expect((await cardOf(given.id)).state).toBe("issued")
})

check("annuler un numéro inconnu, ou sans numéro, répond 404", async ({ cancel }) => {
  for (const serial of ["99999", null])
    expect(await cancel(serial)).toMatchObject({ status: 404, json: { card: null, errors: { base: [UNKNOWN] } } })
})

check("une carte activée ou déjà annulée ne s'annule pas", async ({ used, lost, cancel }) => {
  const refusal = (message: string) => ({ status: 422, json: { errors: { base: [message] } } })
  expect(await cancel(used.serial)).toMatchObject(refusal("Une carte activée ne s'annule pas."))
  expect(await cancel(lost.serial)).toMatchObject(refusal("Cette carte est déjà annulée."))
  expect((await cardOf(used.id)).state).toBe("activated")
})

check("annuler sort une carte de la circulation, sans toucher à ce que le point relais doit", async ({ awa, given, cancel }) => {
  const line = async () =>
    (await new CashboxQuery().call({ at: new Date("2026-11-13T12:00:00Z") })).relays.find((relay) => relay.id === awa.id)
  expect(await line()).toMatchObject({ inCirculation: 15, dueXof: 10_000 })
  await cancel(given.serial)
  expect(await line()).toMatchObject({ inCirculation: 14, dueXof: 10_000, cancelledCount: 3 })
})
