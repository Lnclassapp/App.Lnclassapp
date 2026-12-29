import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import drenas from "#server/api/teams/drenas.routes.ts"
import { createClassroom } from "../../../catalog/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, countOf, invalid, modelOf, refusedWith, said, teamOnly } from "./taxonomy-support.ts"

withDatabase()
testApp(drenas)

const PATH = "/api/teams/drenas"
const abidjan = (name = "Abidjan 1") => create("drenas", { name, slug: "drena-abidjan-1" })
const all = () => db().selectFrom("drenas").select(["name", "slug"]).orderBy("name").execute()

it(
  "réservé à l'équipe",
  inRollback(async () => {
    const { public_id } = await abidjan()
    const body = { name: "Abidjan 2" }
    await expectRights(`GET ${PATH}`, teamOnly(200))
    await expectRights(`GET ${PATH}/new`, teamOnly(200))
    await expectRights(`POST ${PATH}`, teamOnly(200), { body })
    await expectRights(`GET ${PATH}/${public_id}/edit`, teamOnly(200))
    await expectRights(`GET ${PATH}/${public_id}/deletion`, teamOnly(200))
    await expectRights(`PATCH ${PATH}/${public_id}`, teamOnly(200), { body })
    await expectRights(`PUT ${PATH}/${public_id}`, teamOnly(200), { body })
    await expectRights(`DELETE ${PATH}/${public_id}`, teamOnly(200))
    expect(await all()).toEqual([{ name: "Abidjan 1", slug: "drena-abidjan-1" }])
  }),
)

it(
  "la liste par nom, avec le code des imports et les nombres ; vide au départ",
  inRollback(async () => {
    const team = await signInAs("team")
    expect(await modelOf(team, PATH)).toEqual({ drenas: [] })
    const yamoussoukro = await create("drenas", { name: "Yamoussoukro", slug: "drena-yamoussoukro" })
    const { id, public_id } = await abidjan()
    const school = await create("schools", { drena_id: id })
    await createClassroom({ school_id: school.id })
    expect(await modelOf(team, PATH)).toEqual({
      drenas: [
        { publicId: public_id, slug: "drena-abidjan-1", name: "Abidjan 1", schoolsCount: 1, classroomsCount: 1 },
        { publicId: yamoussoukro.public_id, slug: "drena-yamoussoukro", name: "Yamoussoukro", schoolsCount: 0, classroomsCount: 0 },
      ],
    })
  }),
)

it(
  "création : nom resserré, code tiré du nom, message, journal",
  inRollback(async () => {
    const team = await signInAs("team")
    expect(await modelOf(team, `${PATH}/new`)).toEqual({})
    expect(await team.post(PATH, { name: "  Abidjan   1 " })).toMatchObject(said("DRENA « Abidjan 1 » créée."))
    const drena = await db().selectFrom("drenas").selectAll().executeTakeFirstOrThrow()
    expect(drena).toMatchObject({ name: "Abidjan 1", slug: "drena-abidjan-1" })
    expect(await audits()).toEqual([
      {
        action: "school.changed",
        actor_id: team.user.id,
        subject_type: "Drena",
        subject_id: drena.id,
        metadata: { change: "drena.created", name: "Abidjan 1" },
      },
    ])
  }),
)

it(
  "un nom déjà pris, vide ou sans lettre latine est refusé sur le champ ; un corps sans champ répond 400",
  inRollback(async () => {
    await abidjan()
    const team = await signInAs("team")
    for (const [name, message] of [
      ["Abidjan 1", "Une DRENA porte déjà ce nom."],
      ["  ", "Indiquez le nom de la DRENA."],
      ["???", "Le nom doit contenir au moins une lettre ou un chiffre latin."],
    ] as const)
      expect(await team.post(PATH, { name })).toMatchObject(invalid({ name: [message] }))
    expect((await team.post(PATH, { title: "Abidjan 2" })).status).toBe(400)
    expect(await all()).toHaveLength(1)
    expect(await countOf("audit_events")).toBe(0)
  }),
)

it(
  "la fiche rappelle le nom et le code ; renommer garde le code, un nom pris ne change rien",
  inRollback(async () => {
    const { public_id } = await abidjan()
    await create("drenas", { name: "Abidjan 2", slug: "drena-abidjan-2" })
    const team = await signInAs("team")
    expect(await modelOf(team, `${PATH}/${public_id}/edit`)).toEqual({
      publicId: public_id,
      slug: "drena-abidjan-1",
      values: { name: "Abidjan 1" },
    })
    expect(await team.patch(`${PATH}/${public_id}`, { name: "Abidjan 2" })).toMatchObject(
      invalid({ name: ["Une DRENA porte déjà ce nom."] }),
    )
    expect(await all()).toContainEqual({ name: "Abidjan 1", slug: "drena-abidjan-1" })
    expect(await team.patch(`${PATH}/${public_id}`, { name: "Abidjan 1 Plateau" })).toMatchObject(
      said("DRENA « Abidjan 1 Plateau » modifiée."),
    )
    expect(await all()).toContainEqual({ name: "Abidjan 1 Plateau", slug: "drena-abidjan-1" })
    expect((await audits()).map(({ metadata }) => metadata)).toEqual([
      { change: "drena.updated", name: "Abidjan 1 Plateau", previous_name: "Abidjan 1" },
    ])
  }),
)

it(
  "une DRENA inconnue, ou son numéro interne, est introuvable",
  inRollback(async () => {
    const { id } = await abidjan()
    const team = await signInAs("team")
    for (const unknown of ["inconnu", String(id)])
      expect([
        (await team.get(`${PATH}/${unknown}/edit`)).status,
        (await team.get(`${PATH}/${unknown}/deletion`)).status,
        (await team.patch(`${PATH}/${unknown}`, { name: "Abidjan 2" })).status,
        (await team.delete(`${PATH}/${unknown}`)).status,
      ]).toEqual([404, 404, 404, 404])
    expect(await all()).toHaveLength(1)
  }),
)

it(
  "la confirmation nomme la DRENA ; sans établissement, elle est supprimée et journalisée",
  inRollback(async () => {
    const { public_id } = await abidjan()
    const team = await signInAs("team")
    expect(await modelOf(team, `${PATH}/${public_id}/deletion`)).toEqual({ publicId: public_id, name: "Abidjan 1" })
    expect(await team.delete(`${PATH}/${public_id}`)).toMatchObject(said("DRENA « Abidjan 1 » supprimée."))
    expect(await all()).toEqual([])
    expect((await audits()).map(({ metadata }) => metadata)).toEqual([{ change: "drena.deleted", name: "Abidjan 1" }])
  }),
)

it.each([
  [1, "La DRENA « Abidjan 1 » a 1 établissement : elle ne peut pas être supprimée."],
  [2, "La DRENA « Abidjan 1 » a 2 établissements : elle ne peut pas être supprimée."],
])("avec %i établissement(s), la suppression est refusée avec leur nombre", (count, message) =>
  inRollback(async () => {
    const { id, public_id } = await abidjan()
    for (let index = 0; index < count; index++) await create("schools", { drena_id: id })
    expect(await (await signInAs("team")).delete(`${PATH}/${public_id}`)).toMatchObject(refusedWith(message))
    expect(await all()).toHaveLength(1)
    expect(await countOf("audit_events")).toBe(0)
  })(),
)
