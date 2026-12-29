import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import routes from "#server/api/school-admin/level-classrooms.routes.ts"
import { testApp, withDatabase } from "../../../support/index.ts"
import { audits, enrol, refusal, seen, structure, update, YEAR } from "../teams/structure-support.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp(routes)

const PATH = "/api/school-admin/school/level-classrooms"
const SIXTHS = ["6ème 1", "6ème 2", "6ème 3", "6ème 4"]
const remove = ({ public_id }: { public_id: string }) => `${PATH}/${public_id}` as const
const said = (message: string) => ({ status: 200, json: { flash: { kind: "notice", message } } })
const refused = (message: string, status = 422) => refusal(status, "alert", message, true)
const FORBIDDEN = refused("Vous n'avez pas accès à cette action.", 403)

async function setup() {
  const base = await structure()
  const { school, schoolWith, open } = base
  const first = await open("6ème 1")
  for (const name of ["6ème 2", "6ème 3"]) await open(name)
  const last = await open("6ème 4")
  const other = await schoolWith()
  const namesOf = async ({ id }: { id: number } = school) =>
    (await db().selectFrom("classrooms").select("name").where("school_id", "=", id).orderBy("name").execute()).map(({ name }) => name)
  const head = (position?: Parameters<typeof direction>[1]) => direction(base.school, position)
  return { ...base, first, last, other, foreign: await open("6ème 1", "6eme", { school_id: other.id }), namesOf, head }
}

it(
  "GD-08 : « + » crée la « 6ème 5 » dans son établissement, tracée, sans dire l'établissement",
  inRollback(async () => {
    const { school, levels, head } = await setup()
    const admin = await head()
    const reply = await admin.post(PATH, { level: "6eme", series: "" })
    expect(seen(reply)).toEqual(said("Classe « 6ème 5 » ajoutée."))
    expect(reply.text).not.toContain(school.public_id)
    const created = await db().selectFrom("classrooms").selectAll().where("name", "=", "6ème 5").executeTakeFirstOrThrow()
    expect(created).toMatchObject({ school_id: school.id, level_id: levels["6eme"].id, school_year: YEAR, status: "active" })
    expect(await audits()).toEqual([
      {
        action: "school.changed",
        actor_id: admin.user.id,
        subject_type: "School",
        subject_id: school.id,
        metadata: { change: "classroom_added", classroom_public_id: created.public_id, name: "6ème 5" },
      },
    ])
  }),
)

it(
  "GD-09 : « − » retire la dernière classe jamais utilisée, tracée ; pas une autre",
  inRollback(async () => {
    const { first, last, namesOf, head } = await setup()
    const admin = await head()
    expect(seen(await admin.delete(remove(first)))).toEqual(
      refused("Cette classe n'est plus la dernière de son niveau : rechargez la fiche."),
    )
    expect(seen(await admin.delete(remove(last)))).toEqual(said("Classe « 6ème 4 » retirée."))
    expect(await namesOf()).toEqual(SIXTHS.slice(0, 3))
    expect(await audits()).toMatchObject([
      { metadata: { change: "classroom_removed", classroom_public_id: last.public_id, name: "6ème 4" } },
    ])
  }),
)

it(
  "GD-10 : une classe qui a un élève reste, avec le motif de l'équipe",
  inRollback(async () => {
    const { last, namesOf, head } = await setup()
    await enrol(last)
    expect(seen(await (await head()).delete(remove(last)))).toEqual(refused("Cette classe a des élèves : elle ne peut plus être retirée."))
    expect(await namesOf()).toEqual(SIXTHS)
    expect(await audits()).toEqual([])
  }),
)

it(
  "GD-11 : la classe d'un autre établissement donne 404 ; « + » vise celui du compte, jamais un paramètre",
  inRollback(async () => {
    const { other, foreign, namesOf, head } = await setup()
    const admin = await head()
    expect(seen(await admin.delete(remove(foreign)))).toEqual(
      refused("Cette classe n'existe plus : elle a sans doute déjà été retirée.", 404),
    )
    expect(await audits()).toEqual([])
    expect((await admin.post(PATH, { level: "6eme", school_public_id: other.public_id })).status).toBe(200)
    expect([await namesOf(), await namesOf(other)]).toEqual([[...SIXTHS, "6ème 5"], ["6ème 1"]])
  }),
)

it(
  "GD-12 : établissement inactif ou en brouillon : 403 avec le motif, rien n'est écrit",
  inRollback(async () => {
    const { school, last, namesOf, head } = await setup()
    const admin = await head()
    for (const status of ["inactive", "draft"]) {
      await update("schools", school, { status })
      expect(seen(await admin.post(PATH, { level: "6eme" })), status).toEqual(FORBIDDEN)
      expect(seen(await admin.delete(remove(last))), status).toEqual(FORBIDDEN)
    }
    expect(await namesOf()).toEqual(SIXTHS)
    expect(await audits()).toEqual([])
  }),
)

it(
  "une série fermée au niveau est refusée avec le motif",
  inRollback(async () => {
    const { namesOf, head } = await setup()
    expect(seen(await (await head()).post(PATH, { level: "6eme", series: "d" }))).toEqual(
      refused("Ce niveau ne peut pas recevoir de classe dans cet établissement."),
    )
    expect(await namesOf()).toEqual(SIXTHS)
  }),
)

it(
  "ED-30, ED-35 : la vie scolaire n'ajoute ni ne retire ; le chef et son adjoint ajoutent",
  inRollback(async () => {
    const { last, namesOf, head } = await setup()
    for (const position of ["secretary", "educator"] as const) {
      const staff = await head(position)
      expect((await staff.post(PATH, { level: "6eme", series: "" })).status).toBe(403)
      expect((await staff.delete(remove(last))).status).toBe(403)
    }
    expect(await namesOf()).toEqual(SIXTHS)
    expect(await audits()).toEqual([])
    for (const position of ["head", "deputy"] as const)
      expect((await (await head(position)).post(PATH, { level: "6eme", series: "" })).status).toBe(200)
    expect(await namesOf()).toEqual([...SIXTHS, "6ème 5", "6ème 6"])
  }),
)

it(
  "élève, enseignant, équipe et direction sans établissement : 403 ; visiteur : 401",
  inRollback(async () => {
    const { last, namesOf } = await setup()
    await expectOwnSchoolOnly(`POST ${PATH}`, { level: "6eme" })
    await expectOwnSchoolOnly(`DELETE ${remove(last)}`)
    expect(await namesOf()).toEqual(SIXTHS)
  }),
)
