import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import routes from "#server/api/teams/level-classrooms.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, enrol, names, outsiders, refusal, seen, structure, update, YEAR } from "./structure-support.ts"

withDatabase()
testApp(routes)

type Target = { public_id: string }
const path = (school: Target) => `/api/teams/schools/${school.public_id}/level-classrooms` as const
const SIXTHS = ["6ème 1", "6ème 2", "6ème 3", "6ème 4"]
const said = (message: string) => ({ status: 200, json: { flash: { kind: "notice", message } } })
const refused = (message: string, status = 422) => refusal(status, "alert", message, true)

async function setup() {
  const base = await structure()
  const [first, , third, last] = [
    await base.open("6ème 1"),
    await base.open("6ème 2"),
    await base.open("6ème 3"),
    await base.open("6ème 4"),
  ]
  const add = path(base.school)
  return { ...base, first, third, last, add, remove: ({ public_id }: Target) => `${add}/${public_id}` as const }
}

it(
  "CN-09 : seule l'équipe ajoute et retire une classe",
  inRollback(async () => {
    const { add, remove, last } = await setup()
    await expectRights(`POST ${add}`, { ...outsiders, team: 200 }, { body: { level: "6eme" } })
    await expectRights(`DELETE ${remove(last)}`, { ...outsiders, team: 200 })
    expect(await names()).toEqual(SIXTHS)
    expect(await audits()).toEqual([])
  }),
)

it(
  "un établissement inconnu donne 404",
  inRollback(async () => {
    const { last } = await setup()
    const member = await signInAs("team")
    const unknown = path({ public_id: "inconnu" })
    expect((await member.post(unknown, { level: "6eme" })).status).toBe(404)
    expect((await member.delete(`${unknown}/${last.public_id}`)).status).toBe(404)
  }),
)

it(
  "« + » reprend le numéro libéré par un renommage",
  inRollback(async () => {
    const { add, third, last } = await setup()
    await db().deleteFrom("classrooms").where("id", "=", last.id).execute()
    await update("classrooms", third, { name: "6ème A" })
    expect(seen(await (await signInAs("team")).post(add, { level: "6eme", series: "" }))).toEqual(said("Classe « 6ème 3 » ajoutée."))
    expect(await names()).toEqual(["6ème 1", "6ème 2", "6ème 3", "6ème A"])
  }),
)

it(
  "CN-02 : « + » crée la 6ème 5 de l'année, tracée",
  inRollback(async () => {
    const { add, school, levels } = await setup()
    const member = await signInAs("team")
    expect(seen(await member.post(add, { level: "6eme", series: "" }))).toEqual(said("Classe « 6ème 5 » ajoutée."))
    const created = await db().selectFrom("classrooms").selectAll().where("name", "=", "6ème 5").executeTakeFirstOrThrow()
    const expected = { school_id: school.id, level_id: levels["6eme"].id, series_id: null, school_year: YEAR, status: "active" }
    expect(created).toMatchObject({ ...expected, max_students: 80 })
    expect(await audits()).toEqual([
      {
        action: "school.changed",
        actor_id: member.user.id,
        subject_type: "School",
        subject_id: school.id,
        metadata: { change: "classroom_added", classroom_public_id: created.public_id, name: "6ème 5" },
      },
    ])
  }),
)

it(
  "CN-03 : une série suit sa propre numérotation",
  inRollback(async () => {
    const { add, open, d } = await setup()
    await open("Tle D 3", "tle", { series_id: d.id })
    expect((await (await signInAs("team")).post(add, { level: "tle", series: "d" })).status).toBe(200)
    expect(await db().selectFrom("classrooms").select("series_id").where("name", "=", "Tle D 4").execute()).toEqual([{ series_id: d.id }])
  }),
)

it(
  "CN-04 : un brouillon, une série fermée au niveau ou rien de choisi sont refusés, rien n'est écrit",
  inRollback(async () => {
    const { add, schoolWith } = await setup()
    const member = await signInAs("team")
    const draft = await schoolWith({ status: "draft" })
    expect(seen(await member.post(path(draft), { level: "6eme" }))).toEqual(
      refused("Cet établissement est en brouillon : activez-le avant d'y ajouter une classe."),
    )
    const invalid = refused("Ce niveau ne peut pas recevoir de classe dans cet établissement.")
    expect(seen(await member.post(add, { level: "6eme", series: "d" }))).toEqual(invalid)
    expect(seen(await member.post(add, {}))).toEqual(invalid)
    expect(seen(await member.post(add, { level: ["6eme"] }))).toEqual(invalid)
    expect(seen(await member.post(add, { level: "6eme", series: ["d"] }))).toEqual(invalid)
    expect(await names()).toEqual(SIXTHS)
    expect(await audits()).toEqual([])
  }),
)

it(
  "CN-05, CN-07 : « − » retire la dernière classe vide, tracé ; pas une autre, ni deux fois la même",
  inRollback(async () => {
    const { remove, first, last } = await setup()
    const member = await signInAs("team")
    expect(seen(await member.delete(remove(first)))).toEqual(
      refused("Cette classe n'est plus la dernière de son niveau : rechargez la fiche."),
    )
    expect(seen(await member.delete(remove(last)))).toEqual(said("Classe « 6ème 4 » retirée."))
    expect(await names()).toEqual(SIXTHS.slice(0, 3))
    expect(await audits()).toMatchObject([
      { metadata: { change: "classroom_removed", classroom_public_id: last.public_id, name: "6ème 4" } },
    ])
    expect(seen(await member.delete(remove(last)))).toEqual(
      refused("Cette classe n'existe plus : elle a sans doute déjà été retirée.", 404),
    )
  }),
)

it(
  "CN-06 : une classe qui a un élève ne se retire plus",
  inRollback(async () => {
    const { remove, last } = await setup()
    await enrol(last)
    expect(seen(await (await signInAs("team")).delete(remove(last)))).toEqual(
      refused("Cette classe a des élèves : elle ne peut plus être retirée."),
    )
    expect(await names()).toEqual(SIXTHS)
    expect(await audits()).toEqual([])
  }),
)

it(
  "GD-13 : établissement désactivé, « − » reste permis, « + » non",
  inRollback(async () => {
    const { school, add, remove, last } = await setup()
    await update("schools", school, { status: "inactive" })
    const member = await signInAs("team")
    expect((await member.delete(remove(last))).status).toBe(200)
    expect(seen(await member.post(add, { level: "6eme" }))).toEqual(
      refused("Cet établissement est désactivé : il ne reçoit plus de classe."),
    )
    expect(await names()).toEqual(SIXTHS.slice(0, 3))
  }),
)
