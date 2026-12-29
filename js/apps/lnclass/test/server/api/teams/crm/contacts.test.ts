import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { ContactsModel } from "#contracts/teams/crm/contacts.ts"
import type { InteractionFormModel } from "#contracts/teams/crm/dictations.ts"
import type { InteractionsModel } from "#contracts/teams/crm/interactions.ts"
import contacts from "#server/api/teams/crm/contacts.routes.ts"
import interactions from "#server/api/teams/crm/interactions.routes.ts"
import { interaction } from "../../../../crm/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../../support/index.ts"
import { invalid, modelOf, said, teamOnly } from "../taxonomy-support.ts"

withDatabase()
testApp([contacts, interactions])

const VALID = { full_name: "Mme Kouassi", position: "director", phone: "0701020304", note: "" }
const all = () => db().selectFrom("crm_contacts").selectAll().orderBy("id").execute()

async function world() {
  const school = await create("schools")
  const field = await signInAs("team", { team_role: "field" })
  const at = `/api/teams/schools/${school.public_id}` as const
  const contact = (given: Record<string, unknown> = {}) =>
    create("crm_contacts", {
      school_id: school.id,
      full_name: "Mme Kouassi",
      position: "director",
      phone: "0701020304",
      note: "Joignable le matin",
      created_by_id: field.user.id,
      ...given,
    })
  const list = async () => (await modelOf<ContactsModel>(field, `${at}/contacts`)).contacts
  return { school, field, at, contact, list }
}

it(
  "CA-01 : admin et field seuls, à chaque adresse ; rien ne change pour les autres",
  inRollback(async () => {
    const { at, contact } = await world()
    const { public_id } = await contact()
    const member = await signInAs("team", { team_role: "content" })
    const routes = [
      [`GET ${at}/contacts`, 200],
      [`GET ${at}/contacts/new`, 200],
      [`POST ${at}/contacts`, 200],
      [`GET ${at}/contacts/${public_id}/archive`, 200],
      [`DELETE ${at}/contacts/${public_id}`, 200],
    ] as const
    for (const [route] of routes) {
      const [verb, path = ""] = route.split(" ")
      const reply = verb === "GET" ? member.get(path) : verb === "POST" ? member.post(path, VALID) : member.delete(path)
      expect((await reply).status, route).toBe(403)
    }
    expect(await all()).toMatchObject([{ archived_at: null }])
    for (const [route, status] of routes) await expectRights(route, teamOnly(status), { body: VALID })
  }),
)

it(
  "404 : une école inconnue, le contact d'une autre école ou inconnu, qui reste actif",
  inRollback(async () => {
    const { field, at, contact } = await world()
    const mine = await contact()
    const other = await contact({ school_id: (await create("schools")).id })
    const nowhere = "/api/teams/schools/unknown-public/contacts"
    for (const path of [nowhere, `${nowhere}/new`, `${nowhere}/${mine.public_id}/archive`, `${at}/contacts/${other.public_id}/archive`])
      expect((await field.get(path)).status, path).toBe(404)
    expect((await field.post(nowhere, VALID)).status).toBe(404)
    for (const path of [`${nowhere}/${mine.public_id}`, `${at}/contacts/${other.public_id}`, `${at}/contacts/unknown`])
      expect((await field.delete(path)).status, path).toBe(404)
    expect((await all()).map(({ archived_at }) => archived_at)).toEqual([null, null])
  }),
)

it(
  "la liste : les contacts actifs de cette école, sans identifiant interne",
  inRollback(async () => {
    const { list, contact } = await world()
    expect(await list()).toEqual([])
    const { public_id } = await contact()
    await contact({ school_id: (await create("schools")).id, full_name: "Autre école" })
    await contact({ full_name: "Retirée", archived_at: new Date() })
    expect(await list()).toEqual([
      { publicId: public_id, fullName: "Mme Kouassi", position: "director", phone: "0701020304", note: "Joignable le matin" },
    ])
  }),
)

it(
  "CA-09 : l'ajout écrit le contact, son nom sans espace autour, et le dit",
  inRollback(async () => {
    const { school, field, at } = await world()
    const body = { ...VALID, full_name: " Mme Kouassi ", note: "Directrice" }
    expect(await field.post(`${at}/contacts`, body)).toMatchObject(said("Contact ajouté"))
    expect(await all()).toMatchObject([
      {
        school_id: school.id,
        full_name: "Mme Kouassi",
        position: "director",
        phone: "0701020304",
        note: "Directrice",
        created_by_id: field.user.id,
      },
    ])
  }),
)

it(
  "CA-10 : un numéro faux, un nom vide, une fonction inconnue : 422, un texte par champ, rien n'est écrit",
  inRollback(async () => {
    const { field, at } = await world()
    const add = (given: Partial<typeof VALID>) => field.post(`${at}/contacts`, { ...VALID, ...given })
    expect(await add({ phone: "12345" })).toMatchObject(invalid({ phone: ["doit comporter 10 chiffres, par exemple 0701020304"] }))
    expect(await add({ full_name: " ", position: "king" })).toMatchObject(
      invalid({ full_name: ["doit être rempli(e)"], position: ["n'est pas une fonction connue"] }),
    )
    expect(await add({ full_name: "x".repeat(81), note: "x".repeat(501) })).toMatchObject(
      invalid({ full_name: ["est trop long (80 caractères au plus)"], note: ["est trop longue (500 caractères au plus)"] }),
    )
    expect(await all()).toEqual([])
  }),
)

it(
  "CA-09 : confirmer ne retire rien ; retirer archive : ni bloc ni choix, mais le journal garde le nom ; deux fois est sans effet",
  inRollback(async () => {
    const { school, field, at, contact, list } = await world()
    const { id, public_id } = await contact()
    await interaction(school.id, { author_id: field.user.id, contact_id: id, contact_name: "Mme Kouassi" })
    const path = `${at}/contacts/${public_id}` as const
    const confirmation = { schoolPublicId: school.public_id, publicId: public_id, fullName: "Mme Kouassi" }
    expect((await field.get(`${path}/archive`)).json).toEqual(confirmation)
    expect(await list()).toHaveLength(1)

    expect(await field.delete(path)).toMatchObject(said("Contact retiré"))
    const [removed] = await all()
    expect(removed?.archived_at).toBeInstanceOf(Date)
    expect(await list()).toEqual([])
    expect((await modelOf<InteractionFormModel>(field, `${at}/interactions/new`)).contacts).toEqual([])
    expect((await modelOf<InteractionsModel>(field, `${at}/interactions`)).interactions).toMatchObject([{ contactName: "Mme Kouassi" }])

    expect((await field.delete(path)).status).toBe(200)
    expect((await all())[0]?.archived_at).toEqual(removed?.archived_at)
  }),
)
