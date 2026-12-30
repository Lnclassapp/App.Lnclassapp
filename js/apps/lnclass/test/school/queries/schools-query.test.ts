import type { CrmAccountsTable, SchoolsTable } from "@lnclass/db"
import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { Insertable } from "kysely"
import { describe, expect, it } from "vitest"
import { SchoolsQuery } from "#server/infrastructure/school/queries/schools-query.ts"
import { classroom, countQueries, currentYear, database, drena, type Id, inRollback, school, teacher, YEAR } from "./support.ts"

database()

type Filters = NonNullable<Parameters<SchoolsQuery["call"]>[0]>
const query = (filters: Filters = {}) => new SchoolsQuery().call({ schoolYear: YEAR, ...filters })
const crm = (filters: Filters = {}) => query({ withCrm: true, ...filters })
const names = async (filters: Filters) => (await query(filters)).rows.map(({ name }) => name)

/** Beaucoup d'écoles d'un coup : la pagination se prouve sur le volume. */
async function insertSchools(count: number, drenas: Id[]): Promise<number[]> {
  const now = new Date()
  const rows = Array.from({ length: count }, (_, index): Insertable<SchoolsTable> => {
    const number = String(index).padStart(4, "0")
    return {
      public_id: `sch${number.padStart(11, "0")}`,
      drena_id: drenas[index % drenas.length]?.id ?? 0,
      name: `École ${number}`,
      school_type: ["public", "private", "mixed"][index % 3] ?? "public",
      cycle: "both",
      status: "active",
      created_at: now,
      updated_at: now,
      school_code: `aa${number}`.replaceAll("0", "a").replaceAll("1", "b"),
    }
  })
  return (await db().insertInto("schools").values(rows).returning("id").execute()).map(({ id }) => id)
}
const account = (of: Id, attributes: Partial<Insertable<CrmAccountsTable>> = {}) =>
  create("crm_accounts", { school_id: of.id, stage: "prospect", ...attributes })
const member = (first_name: string) => create("users", { role: "team", first_name })

describe("SchoolsQuery", () => {
  it(
    "50 établissements par page, par nom, avec le total et le nombre de pages",
    inRollback(async () => {
      await insertSchools(600, [await drena(), await drena(), await drena()])
      const first = await query()
      expect([first.totalCount, first.page, first.pages, first.rows.length]).toEqual([600, 1, 12, 50])
      expect([first.rows[0]?.name, first.rows.at(-1)?.name]).toEqual(["École 0000", "École 0049"])
      const last = await query({ page: "12" })
      expect([last.page, last.rows.length, last.rows[0]?.name]).toEqual([12, 50, "École 0550"])
    }),
  )

  it(
    "une page hors bornes ou illisible revient dans les bornes",
    inRollback(async () => {
      await insertSchools(60, [await drena()])
      const far = await query({ page: "99" })
      expect([far.page, far.rows.length]).toEqual([2, 10])
      // page[]=2 donne un tableau : la page 1, jamais une erreur.
      for (const page of ["-3", "abc", ["2"], null]) expect((await query({ page })).page, String(page)).toBe(1)
    }),
  )

  it(
    "une ligne : DRENA, type, cycle, statut, classes de l'année et enseignants",
    inRollback(async () => {
      const abidjan = await drena("Abidjan 1")
      const attributes = { name: "Lycée Classique d'Abidjan", sigle: "LCA", school_type: "mixed", cycle: "first", status: "draft" }
      const here = await school({ drena_id: abidjan.id, school_code: "k7m4qz", ...attributes })
      for (const school_year of [YEAR, YEAR, "2025-2026"]) await classroom({ school_id: here.id, school_year })
      await teacher({ school: here })
      expect((await query()).rows).toEqual([
        {
          publicId: here.public_id,
          name: "Lycée Classique d'Abidjan",
          sigle: "LCA",
          drenaPublicId: abidjan.public_id,
          drenaName: "Abidjan 1",
          schoolType: "mixed",
          cycle: "first",
          status: "draft",
          classroomsCount: 2,
          teachersCount: 1,
          schoolCode: "k7m4qz",
          nationalCode: null,
          teamInviteToken: here.team_invite_token,
          schoolCodeRotatedAt: null,
        },
      ])
    }),
  )

  it(
    "filtres : DRENA, type, cycle, statut ; une valeur inconnue est ignorée",
    inRollback(async () => {
      const [abidjan, bouake] = [await drena("Abidjan 1"), await drena("Bouaké")]
      await school({ drena_id: abidjan.id, name: "A public" })
      await school({ drena_id: abidjan.id, name: "B privé", school_type: "private", cycle: "first" })
      await school({ drena_id: bouake.id, name: "C mixte", school_type: "mixed", status: "inactive" })
      const only = abidjan.public_id
      expect(await names({ drena: only })).toEqual(["A public", "B privé"])
      expect(await names({ schoolType: "mixed" })).toEqual(["C mixte"])
      expect(await names({ cycle: "first" })).toEqual(["B privé"])
      expect(await names({ status: "inactive" })).toEqual(["C mixte"])
      expect(await names({ drena: only, schoolType: "private", cycle: "first", status: "active" })).toEqual(["B privé"])
      expect((await query({ schoolType: "privée", cycle: "second", status: "fermé", drena: "" })).totalCount).toBe(3)
      expect((await query({ drena: "drena-inconnue" })).totalCount).toBe(0)
    }),
  )

  it(
    "recherche sur le nom ou le sigle, sans casse ni accents, jamais sur le code national",
    inRollback(async () => {
      await school({ name: "Collège Moderne de Cocody", sigle: "CMC" })
      await school({ name: "Lycée Classique", sigle: "LCA", national_code: "012345" })
      await school({ name: "ÉCOLE PRIMAIRE 100%" })
      const cases: [string, string[]][] = [
        ["college moderne", ["Collège Moderne de Cocody"]],
        [" lca ", ["Lycée Classique"]],
        ["LYCEE", ["Lycée Classique"]],
        ["ecole", ["ÉCOLE PRIMAIRE 100%"]],
        ["100%", ["ÉCOLE PRIMAIRE 100%"]],
        ["_", []],
        ["012345", []],
        ["0123", []],
      ]
      for (const [search, expected] of cases) expect(await names({ search }), search).toEqual(expected)
      expect((await query({ search: "  " })).totalCount).toBe(3)
      expect((await query({ search: "lca" })).rows[0]?.nationalCode).toBe("012345")
    }),
  )

  it(
    "aucun établissement : une page vide",
    inRollback(async () => {
      expect(await query()).toEqual({ rows: [], totalCount: 0, page: 1, pages: 1, crm: new Map() })
    }),
  )

  it(
    "find : la ligne d'un établissement, ou null ; l'année par défaut est l'année en cours",
    inRollback(async () => {
      const here = await school({ name: "Lycée Moderne" })
      await classroom({ school_id: here.id, school_year: currentYear() })
      await classroom({ school_id: here.id, status: "archived" })
      const read = new SchoolsQuery()
      expect(await read.find({ publicId: here.public_id })).toMatchObject({ name: "Lycée Moderne", classroomsCount: 1 })
      expect((await read.call()).rows).toMatchObject([{ classroomsCount: 1 }])
      expect(await read.find({ publicId: "new" })).toBeNull()
    }),
  )

  it(
    "sans withCrm, la page ne porte aucune donnée du suivi",
    inRollback(async () => {
      await account(await school())
      expect((await query()).crm.size).toBe(0)
    }),
  )

  it(
    "filtre par étape affichée et par responsable ; « none » est sans responsable ; une valeur inconnue est ignorée",
    inRollback(async () => {
      const [me, other] = [await member("Yao"), await member("Mariam")]
      const mine = await school({ name: "A démo à moi" })
      await account(mine, { owner_id: me.id, stage: "demo_done" })
      await account(await school({ name: "B démo à l'autre" }), { owner_id: other.id, stage: "demo_done" })
      await account(await school({ name: "C prospect à moi" }), { owner_id: me.id })
      await account(await school({ name: "D sans responsable" }), { stage: "demo_done" })
      await school({ name: "E sans suivi" })
      expect(await names({ stage: "demo_done" })).toEqual(["A démo à moi", "B démo à l'autre", "D sans responsable"])
      expect(await names({ stage: "demo_done", owner: me.public_id })).toEqual(["A démo à moi"])
      expect(await names({ owner: "none" })).toEqual(["D sans responsable", "E sans suivi"])
      expect(await names({ stage: "prospect", owner: "none" })).toEqual(["E sans suivi"])
      expect(await names({ stage: "inconnue" })).toHaveLength(5)
      expect(await names({ owner: " " })).toHaveLength(5)
      expect(await names({ owner: "inconnu" })).toEqual([])
      const cells = (await query({ stage: "demo_done", owner: me.public_id })).crm
      expect(cells).toEqual(new Map([[mine.public_id, { stage: "demo_done", ownerName: "Yao Koné" }]]))
    }),
  )

  it(
    "l'étape affichée croise l'étape saisie et l'usage",
    inRollback(async () => {
      const [subscribed, registered, lost] = [await school({ name: "A" }), await school({ name: "B" }), await school({ name: "C" })]
      await account(subscribed, { stage: "subscribed" })
      await account(registered, { stage: "demo_done" })
      await teacher({ school: registered })
      await account(lost, { stage: "lost", lost_reason: "price" })
      const page = await crm()
      const expected = new Map([
        [subscribed.public_id, { stage: "subscribed", ownerName: null }],
        [registered.public_id, { stage: "registered", ownerName: null }],
        [lost.public_id, { stage: "lost", ownerName: null }],
      ])
      expect(page.crm).toEqual(expected)
      expect(await new SchoolsQuery().crmFor(page.rows)).toEqual(expected)
      expect(await names({ stage: "registered" })).toEqual(["B"])
    }),
  )

  it(
    "le total et les pages suivent le filtre d'étape",
    inRollback(async () => {
      const ids = await insertSchools(120, [await drena()])
      const at = new Date()
      const rows = ids
        .slice(0, 60)
        .map((school_id) => ({ school_id, stage: "demo_done", stage_changed_at: at, created_at: at, updated_at: at }))
      await db().insertInto("crm_accounts").values(rows).execute()
      const page = await crm({ stage: "demo_done", page: "2" })
      expect([page.totalCount, page.page, page.pages, page.rows.length]).toEqual([60, 2, 2, 10])
    }),
  )

  it(
    "le nombre de requêtes ne dépend pas du nombre d'écoles, avec ou sans filtre",
    inRollback(async () => {
      const owner = await member("Yao")
      const seed = async (times: number) => {
        for (let index = 0; index < times; index++) {
          const here = await school()
          await teacher({ school: here })
          await account(here, { owner_id: owner.id, stage: "demo_done" })
        }
      }
      const counts = async () => {
        const read = []
        for (const filters of [{}, { stage: "registered" }, { owner: owner.public_id }]) read.push(await countQueries(() => crm(filters)))
        return read
      }
      await seed(3)
      const few = await counts()
      await seed(9)
      expect(await counts()).toEqual(few)
    }),
  )
})
