import { expect, test } from "vitest"
import { Level } from "../../../src/catalog/entities/level.ts"
import { TaxonomyLookup } from "../../../src/catalog/entities/taxonomy-lookup.ts"
import { ClassroomPlan } from "../../../src/classroom/entities/classroom-plan.ts"
import { DefaultClassroomPlan } from "../../../src/classroom/entities/default-classroom-plan.ts"
import { TaxonomyFixture } from "./taxonomy-fixture.ts"

const NONE = { levels: [], series: [] }
const EMPTY = new ClassroomPlan({ entries: [] })

const rowsFor = (schoolType: string, cycle = "both", lookup = TaxonomyFixture.lookup(), plan = TaxonomyFixture.plan(lookup)) =>
  DefaultClassroomPlan.rowsFor({ school: { schoolType, cycle }, lookup, plan })

/** Le barème public avec un nombre changé, ou retiré (null). */
const planWith = (
  lookup: TaxonomyLookup,
  changes: readonly (readonly [levelId: number, seriesId: number | null, count: number | null])[],
) =>
  new ClassroomPlan({
    entries: TaxonomyFixture.plan(lookup).entries.flatMap((entry) => {
      const change = changes.find(
        ([levelId, seriesId]) => entry.schoolType === "public" && entry.levelId === levelId && entry.seriesId === seriesId,
      )
      if (change === undefined) return [entry]
      return change[2] === null ? [] : [{ ...entry, count: change[2] }]
    }),
  })

test("référentiel de développement : lycée public 77, privé et mixte 38, collèges 28 et 12", () => {
  const { rows, skipped } = rowsFor("public")
  expect(rows).toHaveLength(77)
  expect(skipped).toEqual(NONE)
  expect(rows.filter(({ name }) => name.startsWith("Tle D "))).toHaveLength(6)
  expect(rows.filter(({ name }) => name.startsWith("2nde "))).toHaveLength(12)
  const others = [rowsFor("private"), rowsFor("mixed"), rowsFor("public", "first"), rowsFor("private", "first"), rowsFor("mixed", "first")]
  expect(others.map((generation) => generation.rows.length)).toEqual([38, 38, 28, 12, 12])
})

test("référentiel de production : 89, 44, 28 et 12, comme l'ancienne constante", () => {
  const all = ["a1", "a2", "c", "d"]
  const lookup = TaxonomyFixture.lookup({ pairs: { "2nde": all, "1ere": all, tle: all } })
  const schools = [
    ["public", "both"],
    ["private", "both"],
    ["public", "first"],
    ["private", "first"],
  ] as const
  expect(schools.map(([type, cycle]) => rowsFor(type, cycle, lookup).rows.length)).toEqual([89, 44, 28, 12])
})

test("un collège ne prend que le premier cycle, et ne compte jamais le second comme sauté", () => {
  const plan = new ClassroomPlan({ entries: TaxonomyFixture.plan().entries.filter(({ seriesId }) => seriesId === null) })
  const { rows, skipped } = rowsFor("public", "first", TaxonomyFixture.lookup(), plan)
  expect(rows).toHaveLength(28)
  expect(rows.every(({ levelId, seriesId }) => seriesId === null && levelId <= 4)).toBe(true)
  expect(skipped).toEqual(NONE)
})

test("noms toujours espacés et uniques, liés au niveau et à la série", () => {
  const { rows } = rowsFor("public")
  expect(rows).toEqual(
    expect.arrayContaining([
      { name: "6ème 1", levelId: 1, seriesId: null },
      { name: "Tle D 3", levelId: 7, seriesId: 105 },
      { name: "1ère A1 2", levelId: 6, seriesId: 102 },
    ]),
  )
  expect(new Set(rows.map(({ name }) => name)).size).toBe(rows.length)
})

test("la génération suit le barème reçu ; 0 ne donne aucune classe et ne compte pas comme sauté", () => {
  const lookup = TaxonomyFixture.lookup()
  const { rows, skipped } = rowsFor(
    "public",
    "both",
    lookup,
    planWith(lookup, [
      [1, null, 6],
      [7, 105, 0],
    ]),
  )
  const names = rows.map(({ name }) => name)
  expect(names).toHaveLength(77 + 2 - 6)
  expect(names).toContain("6ème 6")
  expect(names.filter((name) => name.startsWith("Tle D"))).toEqual([])
  expect(skipped).toEqual(NONE)
})

test("une entrée absente ne donne aucune classe et est comptée : niveau, ou couple niveau/série", () => {
  const lookup = TaxonomyFixture.lookup({ pairs: { ...TaxonomyFixture.PAIRS, tle: ["a", "a1", "a2", "c", "d"] } })
  const { rows, skipped } = rowsFor("public", "both", lookup, planWith(lookup, [[2, null, null]]))
  expect(skipped).toEqual({ levels: ["5eme"], series: ["tle/a"] })
  expect(rows).toHaveLength(77 - 4)
})

test("un niveau du second cycle sans série liée est sauté et compté", () => {
  const { rows, skipped } = rowsFor("public", "both", TaxonomyFixture.lookup({ pairs: { ...TaxonomyFixture.PAIRS, "1ere": [] } }))
  expect(skipped).toEqual({ levels: ["1ere"], series: [] })
  expect(rows).toHaveLength(77 - 24)
})

test("référentiel vide ou barème vide : rien à générer", () => {
  expect(rowsFor("public", "both", TaxonomyFixture.lookup({ empty: true }))).toEqual({ rows: [], skipped: NONE })
  expect(rowsFor("public", "both", TaxonomyFixture.lookup(), EMPTY)).toEqual({
    rows: [],
    skipped: {
      levels: ["6eme", "5eme", "4eme", "3eme"],
      series: ["2nde/a", "2nde/c", "1ere/a1", "1ere/a2", "1ere/c", "1ere/d", "tle/a1", "tle/a2", "tle/c", "tle/d"],
    },
  })
})

test("les niveaux viennent par position, quel que soit l'ordre du référentiel", () => {
  const levels = [
    new Level({ id: 1, name: "5ème", slug: "5eme", position: 2, cycle: "first" }),
    new Level({ id: 2, name: "6ème", slug: "6eme", position: 1, cycle: "first" }),
  ]
  const lookup = new TaxonomyLookup({ levels, series: [], materials: [], pairs: [] })
  const plan = new ClassroomPlan({ entries: levels.map(({ id }) => ({ schoolType: "public", levelId: id, seriesId: null, count: 1 })) })
  expect(rowsFor("public", "both", lookup, plan).rows.map(({ name }) => name)).toEqual(["6ème 1", "5ème 1"])
})

test("la feuille de l'écran : une ligne par niveau du premier cycle et par couple lié, avec les deux nombres", () => {
  const lookup = TaxonomyFixture.lookup({ pairs: { "2nde": ["a", "c"], tle: ["a", "a1", "a2", "c", "d"] } })
  const { lines, undefinedCount, totals } = DefaultClassroomPlan.sheet({ plan: TaxonomyFixture.plan(lookup), lookup })
  const none = { public: null, private: null }
  expect(lines.map(({ name, isUnlinked, isUndefined }) => [name, isUnlinked, isUndefined])).toEqual([
    ["6ème", false, false],
    ["5ème", false, false],
    ["4ème", false, false],
    ["3ème", false, false],
    ["2nde A", false, false],
    ["2nde C", false, false],
    ["1ère", true, false],
    ["Tle A", false, true],
    ["Tle A1", false, false],
    ["Tle A2", false, false],
    ["Tle C", false, false],
    ["Tle D", false, false],
  ])
  expect([0, 4, 7].map((index) => lines[index]?.counts)).toEqual([{ public: 4, private: 2 }, { public: 6, private: 3 }, none])
  expect(undefinedCount).toBe(1)
  expect(totals).toEqual({ public: { first: 28, both: 28 + 12 + 13 }, private: { first: 12, both: 12 + 6 + 8 } })
})

test("la clé d'une ligne : code du niveau, puis de la série", () => {
  const { lines } = DefaultClassroomPlan.sheet({ plan: TaxonomyFixture.plan(), lookup: TaxonomyFixture.lookup() })
  expect([0, 4, -1].map((index) => [lines.at(index)?.key, lines.at(index)?.seriesSlug])).toEqual([
    ["6eme", null],
    ["2nde_a", "a"],
    ["tle_d", "d"],
  ])
})

test("un référentiel vide donne une feuille vide et des totaux à zéro", () => {
  const sheet = DefaultClassroomPlan.sheet({ plan: EMPTY, lookup: TaxonomyFixture.lookup({ empty: true }) })
  expect(sheet).toMatchObject({ lines: [], undefinedCount: 0 })
  expect(sheet.totals).toEqual({ public: { first: 0, both: 0 }, private: { first: 0, both: 0 } })
})
