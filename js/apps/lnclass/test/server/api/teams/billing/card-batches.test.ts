import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import type { CardBatchSheetModel, NewCardBatchModel } from "#contracts/teams/billing/card-batches.ts"
import cardBatches from "#server/api/teams/billing/card-batches.routes.ts"
import { expectRights, signInAs, testApp, visitor, withDatabase } from "../../../../support/index.ts"
import { audits, boutiqueAwa } from "../../billing/support.ts"

withDatabase()
testApp(cardBatches)

type Written = { redirect: string; flash: { message: string }; errors: Record<string, string[]> }

async function setup() {
  const { awa, batch } = await boutiqueAwa()
  const team = await signInAs("team")
  const path = `/api/teams/points-relais/${awa.public_id}/lots` as const
  const create = (quantity = "20", unit_price_xof = "10000") => team.post<Written>(path, { quantity, unit_price_xof })
  return { awa, batch, team, path, create, sheet: `/api/teams/lots/${batch.publicId}/planche` as const }
}
const check = (title: string, body: (given: Awaited<ReturnType<typeof setup>>) => Promise<void>) =>
  test(
    title,
    inRollback(async () => body(await setup())),
  )
const batches = async () => (await db().selectFrom("billing_card_batches").select("id").execute()).length

check("un élève, un enseignant et la direction reçoivent 403 partout, un visiteur va à la connexion", async ({ path, sheet }) => {
  const refused = { visitor: 401, student: 403, teacher: 403, school_admin: 403 }
  await expectRights(`GET ${path}/new`, refused)
  await expectRights(`POST ${path}`, refused, { body: { quantity: "20", unit_price_xof: "10000" } })
  await expectRights(`GET ${sheet}`, refused)
  expect(await visitor().get(sheet)).toMatchObject({ json: { redirect: "/login" } })
  expect(await batches()).toBe(1)
})

check("le formulaire nomme le point relais et propose 10 000 F", async ({ awa, team, path }) => {
  expect((await team.get<NewCardBatchModel>(`${path}/new`)).json).toEqual({
    relayPoint: { publicId: awa.public_id, name: "Boutique Awa" },
    values: { quantity: "", unit_price_xof: "10000" },
  })
})

check("un lot de 20 cartes à 10 000 F : numéros et codes uniques, la planche les montre", async ({ team, create }) => {
  const { status, json } = await create()
  expect(status).toBe(200)
  expect(json.redirect).toMatch(/^\/teams\/lots\/\w+\/planche$/)
  expect(json.flash).toEqual({ kind: "notice", message: "Lot de 20 cartes créé." })
  expect(await audits("billing.card_batch_created")).toHaveLength(1)

  const { cards } = (await team.get<CardBatchSheetModel>(`/api${json.redirect}`)).json
  expect(cards).toHaveLength(20)
  expect(new Set(cards.map((card) => card.serialLabel)).size).toBe(20)
  expect(new Set(cards.map((card) => card.displayCode)).size).toBe(20)
  for (const card of cards)
    expect(card).toEqual({
      serialLabel: expect.stringMatching(/^\d{6}$/),
      displayCode: expect.stringMatching(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/),
      priceXof: 10_000,
      validUntil: "2027-07-31",
    })
})

check("un lot offert a des cartes à 0 F", async ({ team, create }) => {
  const { cards } = (await team.get<CardBatchSheetModel>(`/api${(await create("3", "0")).json.redirect}`)).json
  expect(cards.map((card) => card.priceXof)).toEqual([0, 0, 0])
})

check("une quantité hors de 1 à 200 ou un autre prix est refusé en 422, rien n'est créé", async ({ create }) => {
  for (const quantity of ["201", "0"]) {
    const { status, json } = await create(quantity)
    expect(status).toBe(422)
    expect(json.errors).toEqual({ quantity: [expect.stringContaining("1..200")] })
  }
  expect((await create("")).json.errors).toEqual({ quantity: ["Indiquez un nombre de cartes."] })
  expect((await create("3", "5000")).json.errors).toEqual({ unit_price_xof: ["Choisissez 10 000 F ou offert."] })
  expect(await batches()).toBe(1)
})

check("un point relais inconnu est introuvable, un point relais désactivé est refusé", async ({ awa, team, create }) => {
  expect((await team.get("/api/teams/points-relais/Inconnu/lots/new")).status).toBe(404)
  expect((await team.post("/api/teams/points-relais/Inconnu/lots", { quantity: "3" })).status).toBe(404)
  await db().updateTable("billing_relay_points").set({ active: false }).where("id", "=", awa.id).execute()
  expect(await create()).toMatchObject({
    status: 422,
    json: { errors: { base: ["Ce point relais est désactivé : réactivez-le avant de créer un lot."] } },
  })
  expect(await batches()).toBe(1)
})

check("la planche n'entre dans aucun cache", async ({ team, sheet }) => {
  const { status, headers } = await team.get(sheet)
  expect(status).toBe(200)
  expect(headers.get("Cache-Control")).toMatch(/no-store/)
  expect(headers.get("Pragma")).toBe("no-cache")
})

check("chaque affichage écrit un audit sans aucun code ; un lot inconnu est introuvable et n'en écrit pas", async (given) => {
  const { awa, batch, team, sheet } = given
  for (let n = 0; n < 2; n++) await team.get(sheet)
  expect((await team.get("/api/teams/lots/Inconnu/planche")).status).toBe(404)
  const printed = await audits("billing.card_batch_printed")
  expect(printed).toHaveLength(2)
  expect(printed[1]).toMatchObject({
    actor_id: team.user.id,
    subject_id: batch.id,
    metadata: { relay_point_id: awa.id, batch_public_id: batch.publicId },
  })
  const written = JSON.stringify(printed.map((event) => event.metadata))
  for (const card of batch.cards) expect(written).not.toContain(card.code)
})
