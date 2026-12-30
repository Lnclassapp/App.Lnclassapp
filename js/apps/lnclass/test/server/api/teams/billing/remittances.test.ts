import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { afterEach, expect, test, vi } from "vitest"
import type { NewRemittanceModel } from "#contracts/teams/billing/remittances.ts"
import remittances from "#server/api/teams/billing/remittances.routes.ts"
import { events, expectRights, signInAs, testApp, visitor, withDatabase } from "../../../../support/index.ts"
import { audits, boutiqueAwa, travelTo } from "../../billing/support.ts"

withDatabase()
testApp(remittances)
afterEach(() => void vi.useRealTimers())

const PATH = "/api/teams/versements"

async function setup() {
  const { awa } = await boutiqueAwa()
  const team = await signInAs("team")
  const record = (fields: Record<string, string> = {}) =>
    team.post<{ errors: Record<string, string[]> }>(PATH, {
      relay_point_public_id: awa.public_id,
      amount_xof: "5000",
      reference: "WAVE-5",
      ...fields,
    })
  const lines = () => db().selectFrom("billing_remittances").selectAll().where("relay_point_id", "=", awa.id).orderBy("id").execute()
  return { awa, team, record, lines }
}
const check = (title: string, body: (given: Awaited<ReturnType<typeof setup>>) => Promise<void>) =>
  test(
    title,
    inRollback(async () => body(await setup())),
  )

check("un enseignant, un élève et la direction reçoivent 403, un visiteur va à la connexion", async ({ awa, lines }) => {
  const refused = { visitor: 401, teacher: 403, student: 403, school_admin: 403 }
  await expectRights(`GET ${PATH}/new`, refused)
  await expectRights(`POST ${PATH}`, refused, { body: { relay_point_public_id: awa.public_id, amount_xof: "5000" } })
  expect(await visitor().get(`${PATH}/new`)).toMatchObject({ json: { redirect: "/login" } })
  expect(await lines()).toHaveLength(2)
})

check("le formulaire propose les points relais et l'instant présent, sans les secondes", async ({ awa }) => {
  travelTo("2026-11-13T12:34:56Z")
  const { json } = await (await signInAs("team")).get<NewRemittanceModel>(`${PATH}/new`)
  expect(json).toEqual({
    relayPoints: [["Boutique Awa", awa.public_id]],
    values: { relay_point_public_id: null, received_at: "2026-11-13T12:34" },
  })
})

check("ouvert depuis une fiche, le point relais est déjà choisi", async ({ awa, team }) => {
  const { json } = await team.get<NewRemittanceModel>(`${PATH}/new?relay_point_public_id=${awa.public_id}`)
  expect(json.values.relay_point_public_id).toBe(awa.public_id)
})

check("un versement est écrit et journalisé ; la page reste où elle est", async ({ team, record, lines }) => {
  expect(await record({ received_at: "2026-11-13T09:30" })).toMatchObject({
    status: 200,
    json: { flash: { kind: "notice", message: "Versement enregistré" } },
  })
  const last = (await lines()).at(-1)
  expect(last).toMatchObject({
    amount_xof: 5_000,
    recorded_by_id: team.user.id,
    reference: "WAVE-5",
    received_at: new Date("2026-11-13T09:30:00Z"),
  })
  expect(await audits("billing.remittance_recorded")).toMatchObject([{ actor_id: team.user.id, subject_id: last?.id }])
  expect(await events("remittance_recorded")).toMatchObject([{ user_id: team.user.id, properties: { amount_xof: 5_000 } }])
})

check("un montant négatif sans motif est refusé avec sa raison, rien n'est écrit", async ({ record, lines }) => {
  const { status, json } = await record({ amount_xof: "-10000" })
  expect(status).toBe(422)
  expect(json.errors).toEqual({ reason: ["Indiquez le motif d'une correction."] })
  expect(await lines()).toHaveLength(2)
})

check("un montant négatif avec un motif ramène le total, les deux lignes restent", async ({ record, lines }) => {
  await record({ amount_xof: "10000" })
  expect((await record({ amount_xof: "-10000", reason: "saisi par erreur" })).status).toBe(200)
  const amounts = (await lines()).map((line) => line.amount_xof)
  expect(amounts.slice(-2)).toEqual([10_000, -10_000])
  expect(amounts.reduce((sum, amount) => sum + amount, 0)).toBe(20_000)
})

for (const [title, fields, errors] of [
  ["un point relais inconnu", { relay_point_public_id: "inconnu" }, { relay_point_public_id: ["Choisissez un point relais."] }],
  ["une date illisible", { received_at: "31/13/2026" }, { received_at: ["La date n'est pas lisible. Choisissez-la dans le sélecteur."] }],
  ["un montant absent", { amount_xof: "" }, { amount_xof: ["Indiquez le montant."] }],
] as const)
  check(`${title} est refusé en 422, rien n'est écrit`, async ({ record, lines }) => {
    expect(await record(fields)).toMatchObject({ status: 422, json: { errors } })
    expect(await lines()).toHaveLength(2)
  })
