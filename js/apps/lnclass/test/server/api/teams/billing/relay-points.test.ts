import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import type { EditRelayPointModel, NewRelayPointModel, RelayPointModel, RelayPointsModel } from "#contracts/teams/billing/relay-points.ts"
import relayPoints from "#server/api/teams/billing/relay-points.routes.ts"
import { expectRights, signInAs, testApp, visitor, withDatabase } from "../../../../support/index.ts"
import { audits, boutiqueAwa } from "../../billing/support.ts"

withDatabase()
testApp(relayPoints)

const PATH = "/api/teams/points-relais"
const KOUASSI = { name: "Boutique Kouassi", location: "Gare routière", phone: "0501020304", active: "1" }

async function setup() {
  const { awa, batch, remit } = await boutiqueAwa()
  const school = await create("schools", { name: "Collège Saint Michel" })
  const other = await create("schools", { name: "Lycée Moderne" })
  const serve = (schoolId: number) => create("billing_relay_point_schools", { relay_point_id: awa.id, school_id: schoolId })
  return { awa, batch, remit, school, other, serve, team: await signInAs("team"), show: `${PATH}/${awa.public_id}` as const }
}
const check = (title: string, body: (given: Awaited<ReturnType<typeof setup>>) => Promise<void>) =>
  test(
    title,
    inRollback(async () => body(await setup())),
  )

const kouassi = () => db().selectFrom("billing_relay_points").selectAll().where("name", "=", "Boutique Kouassi").executeTakeFirst()
const schoolsOf = async (id: number | undefined) =>
  (
    await db()
      .selectFrom("billing_relay_point_schools")
      .select("school_id")
      .where("relay_point_id", "=", Number(id))
      .orderBy("school_id")
      .execute()
  ).map((row) => row.school_id)

check("un élève, un enseignant et la direction reçoivent 403 partout, un visiteur va à la connexion", async ({ show }) => {
  const refused = { visitor: 401, student: 403, teacher: 403, school_admin: 403 }
  for (const route of [`GET ${PATH}`, `GET ${PATH}/new`, `GET ${show}`, `GET ${show}/edit`] as const) await expectRights(route, refused)
  for (const route of [`POST ${PATH}`, `PATCH ${show}`, `PUT ${show}`] as const) await expectRights(route, refused, { body: KOUASSI })
  expect(await visitor().get(PATH)).toMatchObject({ json: { redirect: "/login" } })
  expect(await kouassi()).toBeUndefined()
})

check("la liste montre les points relais par nom, avec le nombre de leurs écoles et leur état", async ({ awa, school, serve, team }) => {
  await serve(school.id)
  const { json } = await team.get<RelayPointsModel>(PATH)
  expect(json.relayPoints).toEqual([
    {
      publicId: awa.public_id,
      name: "Boutique Awa",
      location: "Près du marché",
      phone: "07 00 00 00 00",
      active: true,
      schoolsCount: 1,
    },
  ])
})

check("le formulaire de création est vide, actif, avec les écoles à cocher", async ({ school, team }) => {
  const { json } = await team.get<NewRelayPointModel>(`${PATH}/new`)
  expect(json.values).toEqual({ name: null, location: null, phone: null, active: "1", school_ids: [] })
  expect(json.schoolChoices).toContainEqual([expect.stringMatching(/^Collège Saint Michel \(.+\)$/), school.public_id])
})

check("créer « Boutique Kouassi » rattachée à deux écoles, la création est journalisée", async ({ school, other, team }) => {
  const reply = await team.post(PATH, { ...KOUASSI, school_ids: [school.public_id, other.public_id] })
  const created = await kouassi()
  expect(reply).toMatchObject({
    status: 200,
    json: {
      redirect: `/teams/points-relais/${created?.public_id}`,
      flash: { kind: "notice", message: "Point relais « Boutique Kouassi » créé." },
    },
  })
  expect(created?.phone).toBe("05 01 02 03 04")
  expect(await schoolsOf(created?.id)).toEqual([school.id, other.id])
  const { json } = await team.get<RelayPointModel>(`${PATH}/${created?.public_id}`)
  expect(json).toMatchObject({ name: "Boutique Kouassi", schoolNames: ["Collège Saint Michel", "Lycée Moderne"], batches: [] })
  expect(await audits("billing.relay_point_saved")).toMatchObject([{ actor_id: team.user.id, metadata: { change: "created" } }])
})

check("une saisie invalide répond 422 avec ses erreurs, une saisie absente 400", async ({ team }) => {
  const { status, json } = await team.post<{ errors: Record<string, string[]> }>(PATH, { ...KOUASSI, name: " ", phone: "12" })
  expect(status).toBe(422)
  expect(json.errors).toEqual({
    name: ["Indiquez le nom du point relais."],
    phone: ["Le téléphone doit avoir dix chiffres, par exemple 07 00 00 00 00."],
  })
  expect((await team.post(PATH, {})).status).toBe(400)
  expect(await kouassi()).toBeUndefined()
})

check("modifier un point relais remplace ses écoles et peut le désactiver", async ({ awa, school, other, serve, team, show }) => {
  await serve(school.id)
  const { json } = await team.get<EditRelayPointModel>(`${show}/edit`)
  expect(json).toMatchObject({ publicId: awa.public_id, values: { name: "Boutique Awa", active: "1", school_ids: [school.public_id] } })

  const body = { ...KOUASSI, name: "Boutique Awa 2", active: "0", school_ids: [other.public_id] }
  expect((await team.patch(show, body)).json).toEqual({
    redirect: `/teams/points-relais/${awa.public_id}`,
    flash: { kind: "notice", message: "Point relais « Boutique Awa 2 » modifié." },
  })
  const [row] = await db().selectFrom("billing_relay_points").selectAll().where("id", "=", awa.id).execute()
  expect(row).toMatchObject({ name: "Boutique Awa 2", active: false })
  expect(await schoolsOf(awa.id)).toEqual([other.id])
  expect((await audits("billing.relay_point_saved")).at(-1)).toMatchObject({ metadata: { change: "updated" } })
})

check("un point relais inconnu est introuvable", async ({ team }) => {
  expect((await team.get(`${PATH}/Inconnu`)).status).toBe(404)
  expect((await team.get(`${PATH}/Inconnu/edit`)).status).toBe(404)
  expect((await team.patch(`${PATH}/Inconnu`, KOUASSI)).status).toBe(404)
})

check("la fiche montre le point relais, sa caisse, ses versements et ses lots", async ({ awa, batch, team, show }) => {
  const { json } = await team.get<RelayPointModel>(show)
  expect(json).toEqual({
    publicId: awa.public_id,
    name: "Boutique Awa",
    location: "Près du marché",
    phone: "07 00 00 00 00",
    active: true,
    schoolNames: [],
    cashbox: { issuedCount: 20, activatedCount: 3, cancelledCount: 2, inCirculation: 15, remittedXof: 20_000, dueXof: 10_000 },
    remittances: ["WAVE-0002", "WAVE-0001"].map((reference) => ({
      publicId: expect.any(String),
      receivedOn: "2026-11-12",
      amountXof: 10_000,
      reference,
      reason: null,
    })),
    batches: [{ publicId: batch.publicId, createdOn: "2026-11-09", quantity: 20, unitPriceXof: 10_000 }],
  })
})

check("l'audit garde les écoles réellement rattachées : une école inconnue est écartée", async ({ school, team }) => {
  await team.post(PATH, { ...KOUASSI, school_ids: [school.public_id, "Inconnue"] })
  expect(await schoolsOf((await kouassi())?.id)).toEqual([school.id])
  expect(await audits("billing.relay_point_saved")).toMatchObject([{ metadata: { school_ids: [school.id] } }])
})

check("la fiche montre la ligne d'un versement négatif et le reste dû corrigé", async ({ remit, team, show }) => {
  await remit(-10_000, "WAVE-0003", "saisi par erreur", new Date("2026-11-13T09:00:00Z"))
  const { json } = await team.get<RelayPointModel>(show)
  expect(json.remittances).toHaveLength(3)
  expect(json.remittances[0]).toMatchObject({ amountXof: -10_000, reference: "WAVE-0003", reason: "saisi par erreur" })
  expect(json.cashbox.dueXof).toBe(20_000)
})
