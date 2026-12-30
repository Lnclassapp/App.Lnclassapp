import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { ReportingPeriod } from "@lnclass/domain/school/entities/reporting-period"
import { startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { describe, expect, it } from "vitest"
import type { PageParam } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"
import { DrenaSchoolsQuery } from "#server/infrastructure/school/queries/drena-schools-query.ts"
import { TeamDashboardQuery } from "#server/infrastructure/school/queries/team-dashboard-query.ts"
import { type Cache, databaseCache, nullCache } from "#server/infrastructure/shared/cache.ts"
import * as support from "./support.ts"
import {
  attach,
  countQueries,
  database,
  daysAgo,
  drena,
  type Id,
  inRollback,
  join,
  leave,
  level,
  student,
  teacher,
  travelTo,
} from "./support.ts"

database()

const today = () => toCalendarDate(new Date())
type Reading = { of?: string | null; period?: string; cache?: Cache }

async function setup() {
  const abidjan = await drena("Abidjan 1")
  const { id: level_id } = await level()
  const { id } = await support.create("exercises")
  const dashboard = ({ of = abidjan.public_id, period = "7d", cache = nullCache }: Reading = {}) =>
    new TeamDashboardQuery({ cache }).call({ period: ReportingPeriod.parse(period, { today: today() }), drenaPublicId: of })
  // La page comme l'API la lit : les chiffres et les lignes, puis une page de celles-ci.
  const page = async ({ search = null, page = 1, ...reading }: Reading & { search?: string | null; page?: PageParam } = {}) => {
    const board = await dashboard(reading)
    if (!board.drena || !board.schoolRows) throw new Error("aucune DRENA")
    return new DrenaSchoolsQuery().page({ drena: board.drena, rows: board.schoolRows, search, page })
  }
  const drenaRow = async (period = "7d") => {
    const { drenas } = await dashboard({ period })
    expect(drenas).toHaveLength(1)
    return figures(drenas[0])
  }
  const school = (name?: string, attributes: Parameters<typeof support.school>[0] = {}) =>
    support.school({ drena_id: abidjan.id, ...(name ? { name } : {}), ...attributes })
  const classroom = (of: Id, attributes: Parameters<typeof support.classroom>[0] = {}) =>
    support.classroom({ school_id: of.id, level_id, ...attributes })
  const works = async (of: Id | null, days: number, attributes: Parameters<typeof student>[0] = {}) => {
    const user = await student({ ...(of ? { classroom: of } : {}), ...attributes })
    await support.session(user, { id }, { started_at: daysAgo(days) })
    return user
  }
  return { abidjan, dashboard, page, drenaRow, school, classroom, works, exercise: { id } }
}
type Figures = { classroomsCount: number; teachersCount: number; studentsCount: number; activeStudentsCount: number }
const figures = (row: Figures | undefined) => row && [row.classroomsCount, row.teachersCount, row.studentsCount, row.activeStudentsCount]
const names = ({ rows }: { rows: { name: string }[] }) => rows.map(({ name }) => name)
const lycees = (count: number, from = 1) => Array.from({ length: count }, (_, index) => `Lycée ${String(index + from).padStart(2, "0")}`)

describe("DrenaSchoolsQuery", () => {
  it(
    "une DRENA inconnue ou vide : la vue nationale, sans ligne d'établissement",
    inRollback(async () => {
      const { school, dashboard } = await setup()
      await school()
      for (const of of ["inconnue", "", null]) expect(await dashboard({ of }), String(of)).toMatchObject({ drena: null, schoolRows: null })
    }),
  )

  it(
    "une DRENA sans établissement : une première page vide",
    inRollback(async () => {
      const { abidjan, page } = await setup()
      expect(await page()).toEqual({ drena: { publicId: abidjan.public_id, name: "Abidjan 1" }, rows: [], page: 1, pages: 1, total: 0 })
    }),
  )

  it(
    "RE-07 : les établissements actifs de la DRENA, avec classes, enseignants, élèves et élèves actifs",
    inRollback(async () => {
      const { page, school, classroom, works, exercise } = await setup()
      const lycee = await school("Lycée Classique d'Abidjan")
      const room = await classroom(lycee)
      await classroom(lycee)
      await teacher({ school: lycee, classrooms: [room] })
      await support.session(await works(room, 1), exercise, { started_at: daysAgo(2), status: "abandoned" })
      await student({ classroom: room })
      const empty = await school("Collège sans classe")
      await classroom(await support.school({ name: "Lycée de Bouaké" }))
      expect(await page()).toMatchObject({
        total: 2,
        rows: [
          {
            publicId: lycee.public_id,
            name: "Lycée Classique d'Abidjan",
            status: "active",
            classroomsCount: 2,
            teachersCount: 1,
            studentsCount: 2,
            activeStudentsCount: 1,
          },
          { publicId: empty.public_id, classroomsCount: 0, teachersCount: 0, studentsCount: 0, activeStudentsCount: 0 },
        ],
      })
    }),
  )

  it(
    "les chiffres suivent les définitions de la ligne DRENA, un établissement à la fois",
    inRollback(async () => {
      const { page, school, classroom, works } = await setup()
      const here = await school()
      const room = await classroom(here)
      const archived = await classroom(here, { status: "archived" })
      await classroom(here, { school_year: "2020-2021" })
      await teacher({ school: here })
      await teacher({ school: here, anonymized_at: new Date() })
      // ADR-0094 §4.6 : rattaché ici en établissement secondaire, il compte ici aussi.
      await attach(await teacher(), here)
      await works(room, 20)
      await student({ classroom: room, anonymized_at: new Date() })
      await leave(await student({ classroom: room }))
      await join(await student(), room, { primary: false })
      await student({ classroom: archived })
      expect((await page()).rows.map(figures)).toEqual([[1, 2, 1, 0]])
      expect((await page({ period: "30d" })).rows.map(figures)).toEqual([[1, 2, 1, 1]])
    }),
  )

  it(
    "ME-23 : l'enseignant de deux établissements compte dans chacun ; la ligne DRENA est leur somme ; un seul compte national",
    inRollback(async () => {
      const { page, dashboard, drenaRow, school } = await setup()
      const [first, second] = [await school("A"), await school("B")]
      await attach(await teacher({ school: first }), second)
      expect((await page()).rows.map(({ teachersCount }) => teachersCount)).toEqual([1, 1])
      expect(await drenaRow()).toEqual([0, 2, 0, 0])
      expect((await dashboard({ of: null })).accounts.teachers).toBe(1)
    }),
  )

  it(
    "un établissement inactif ou en brouillon n'est listé, avec son statut, que s'il a encore des chiffres",
    inRollback(async () => {
      const { page, school, classroom } = await setup()
      await school("A actif")
      await student({ classroom: await classroom(await school("B fermé", { status: "inactive" })) })
      await teacher({ school: await school("C brouillon", { status: "draft" }) })
      await school("D fermé sans rien", { status: "inactive" })
      const empty = await school("E brouillon sans rien", { status: "draft" })
      await classroom(empty, { status: "archived" })
      await teacher({ school: empty, anonymized_at: new Date() })
      const { rows, total } = await page()
      expect(rows.map(({ name, status }) => [name, status])).toEqual([
        ["B fermé", "inactive"],
        ["A actif", "active"],
        ["C brouillon", "draft"],
      ])
      expect(total).toBe(3)
    }),
  )

  it(
    "RE-08 : la somme des établissements est la ligne DRENA du tableau de bord, sur chaque période",
    inRollback(async () => {
      const { page, drenaRow, school, classroom, works } = await setup()
      const [first, second] = [await school(), await school(undefined, { status: "inactive" })]
      await school()
      const [firstRoom, secondRoom] = [await classroom(first), await classroom(second)]
      await classroom(first)
      await teacher({ school: first, classrooms: [firstRoom] })
      await teacher({ school: second })
      await teacher({ school: first, anonymized_at: new Date() })
      await works(firstRoom, 1)
      await works(firstRoom, 20)
      await works(secondRoom, 3)
      await works(secondRoom, 200)
      await works(firstRoom, 1, { anonymized_at: new Date() })
      await student({ classroom: await classroom(first, { status: "archived" }) })
      await student({ classroom: await classroom(await support.school()) })
      for (const period of ["7d", "30d", "year"]) {
        const rows = (await page({ period })).rows.map((row) => figures(row) ?? [])
        const sums = [0, 1, 2, 3].map((column) => rows.reduce((sum, row) => sum + (row[column] ?? 0), 0))
        expect(sums, period).toEqual(await drenaRow(period))
      }
      expect([await drenaRow("30d"), await drenaRow("7d")]).toEqual([
        [3, 2, 4, 3],
        [3, 2, 4, 2],
      ])
    }),
  )

  it(
    "RE-08 en vue année : les lignes sont gardées avec les chiffres, et relues avec eux",
    inRollback(async () => {
      const now = new Date("2026-10-15T12:00:00Z")
      travelTo(now)
      const { page, dashboard, school, classroom } = await setup()
      const room = await classroom(await school())
      const year = { period: "year", cache: databaseCache }
      const read = async () => [(await page(year)).rows[0]?.studentsCount, (await dashboard(year)).accounts.students]
      await student({ classroom: room })
      await dashboard(year)
      await student({ classroom: room })
      travelTo(new Date(now.getTime() + 299_000))
      expect(await read()).toEqual([1, 1])
      travelTo(new Date(now.getTime() + 301_000))
      expect(await read()).toEqual([2, 2])
    }),
  )

  it(
    "RE-09 : 25 par page, par élèves puis par nom, sans classe compris",
    inRollback(async () => {
      const { page, school, classroom } = await setup()
      const [big, small] = [await classroom(await school("Lycée 30")), await classroom(await school("Lycée 29"))]
      for (const room of [big, big, big, small]) await student({ classroom: room })
      for (const name of lycees(28)) await school(name)
      const [first, second] = [await page(), await page({ page: 2 })]
      expect([first.total, first.pages, first.page, first.rows.length]).toEqual([30, 2, 1, 25])
      expect(first.rows.slice(0, 4).map((row) => [row.name, row.studentsCount])).toEqual([
        ["Lycée 30", 3],
        ["Lycée 29", 1],
        ["Lycée 01", 0],
        ["Lycée 02", 0],
      ])
      expect([second.page, names(second)]).toEqual([2, lycees(5, 24)])
    }),
  )

  it(
    "une page trop grande lit la dernière, une page invalide la première",
    inRollback(async () => {
      const { page, school } = await setup()
      for (const name of lycees(27)) await school(name)
      const read = async (raw: PageParam) => {
        const found = await page({ page: raw })
        return [found.page, found.rows.length]
      }
      expect(await read(99)).toEqual([2, 2])
      expect(await read("2")).toEqual([2, 2])
      for (const raw of ["abc", null, "", "0", "-3", ["2"]]) expect(await read(raw), String(raw)).toEqual([1, 25])
    }),
  )

  it(
    "RE-10 : la recherche lit les noms de toutes les pages, sans casse ni accents, dans la DRENA seulement",
    inRollback(async () => {
      const { page, school } = await setup()
      for (const name of lycees(26)) await school(name.replace("Lycée", "Collège"))
      const cocody = await school("Lycée Moderne de Cocody")
      await support.school({ name: "Lycée Moderne de Cocody" })
      expect(names(await page({ page: 2 }))).toContain("Lycée Moderne de Cocody")
      for (const search of ["cocody", "  COCODY ", "lycee moderne"]) {
        const found = await page({ search })
        expect([found.rows.map(({ publicId }) => publicId), found.total, found.page, found.pages], search).toEqual([
          [cocody.public_id],
          1,
          1,
          1,
        ])
      }
      for (const search of ["collège 0", "COLLEGE 0"]) expect((await page({ search })).total, search).toBe(9)
      expect(await page({ search: "zzz" })).toMatchObject({ rows: [], total: 0 })
      expect((await page({ search: "" })).total).toBe(27)
    }),
  )

  it(
    "les jokers de LIKE sont du texte",
    inRollback(async () => {
      const { page, school } = await setup()
      await school("Lycée 100% réussite")
      await school("Lycée A")
      expect(names(await page({ search: "100%" }))).toEqual(["Lycée 100% réussite"])
      expect(names(await page({ search: "_" }))).toEqual([])
    }),
  )

  it(
    "une requête pour les lignes, une pour une recherche, quel que soit le nombre d'établissements",
    inRollback(async () => {
      const { abidjan, school, classroom, works } = await setup()
      const seed = async (count: number) => {
        for (let index = 0; index < count; index++) {
          const here = await school()
          const room = await classroom(here)
          await teacher({ school: here, classrooms: [room] })
          await works(room, 1)
        }
      }
      const query = new DrenaSchoolsQuery()
      const since = startOfDay(ReportingPeriod.parse("7d", { today: today() }).since)
      const read = () => query.rows({ drenaId: abidjan.id, year: SchoolYear.current(today()), since })
      await seed(2)
      expect(await countQueries(read)).toBe(1)
      await seed(28)
      expect(await countQueries(read)).toBe(1)
      const rows = await read()
      expect(rows).toHaveLength(30)
      const of = { drena: { publicId: abidjan.public_id, name: abidjan.name }, rows, page: 2 }
      expect(await countQueries(() => query.page(of))).toBe(0)
      expect(await countQueries(() => query.page({ ...of, search: "lycée" }))).toBe(1)
    }),
  )
})
