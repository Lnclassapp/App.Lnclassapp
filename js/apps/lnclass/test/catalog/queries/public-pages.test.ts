import { inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { HomepageMaterialsQuery } from "#server/infrastructure/catalog/queries/homepage-materials-query.ts"
import { PublicCourses } from "#server/infrastructure/catalog/queries/public-courses.ts"
import { PublicLevelsQuery } from "#server/infrastructure/catalog/queries/public-levels-query.ts"
import { PublicMaterialQuery } from "#server/infrastructure/catalog/queries/public-material-query.ts"
import { PublicSeriesQuery } from "#server/infrastructure/catalog/queries/public-series-query.ts"
import { PublicSitemapQuery } from "#server/infrastructure/catalog/queries/public-sitemap-query.ts"
import {
  countQueries,
  createCourse,
  createLevel,
  createMaterial,
  createSeries,
  defined,
  fetch,
  linkLevelSeries,
  seedReferential,
  slugs,
} from "./support.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

const names = (rows: { name: string }[]): string[] => rows.map(({ name }) => name)
const range = (count: number): number[] => Array.from({ length: count }, (_, index) => index)

test(
  "HomepageMaterialsQuery : les matières d'un cours publié, dans l'ordre du programme, en une requête",
  inRollback(async () => {
    const level = await createLevel()
    for (const name of ["SVT", "Mathématiques", "Allemand"]) await createCourse({ level, material: await createMaterial(name) })
    await createCourse({ level, material: await createMaterial("Philosophie"), status: "draft" })

    expect(await new HomepageMaterialsQuery().call()).toEqual([
      ["mathematiques", "Mathématiques", "science"],
      ["svt", "SVT", "science"],
      ["allemand", "Allemand", "science"],
    ])
    expect(await countQueries(() => new HomepageMaterialsQuery().call())).toBe(1)
  }),
)

describe("PublicCourses", () => {
  const setup = async () => ({
    tle: await createLevel("Tle", 7),
    maths: await createMaterial("Mathématiques"),
    philo: await createMaterial("Philosophie", { category: "literature" }),
  })
  const groups = () => PublicCourses.groupsByMaterial(PublicCourses.scope())

  test(
    "CC-06 : seulement les cours publiés ; sans cours publié, ni groupe ni any",
    inRollback(async () => {
      const { tle, maths } = await setup()
      for (const status of ["draft", "archived"]) await createCourse({ level: tle, material: maths, status })
      expect(await PublicCourses.any()).toBe(false)
      expect(await groups()).toEqual({ groups: [], totalCount: 0, common: false })

      const { id } = await createCourse({ level: tle, material: maths })
      expect(await PublicCourses.scope().select("courses.id").execute()).toEqual([{ id }])
      expect(await PublicCourses.any()).toBe(true)
    }),
  )

  test(
    "CC-03 : les groupes suivent le rang des matières ; sans rang, après, par nom",
    inRollback(async () => {
      const { tle, maths, philo } = await setup()
      for (const material of [philo, await createMaterial("SVT"), maths, await createMaterial("Allemand")])
        await createCourse({ level: tle, material })

      const materials = (await groups()).groups.map(({ material }) => material)
      expect(slugs(materials)).toEqual(["mathematiques", "svt", "philosophie", "allemand"])
      expect(materials[2]).toEqual({ slug: "philosophie", name: "Philosophie", category: "literature" })
    }),
  )

  test(
    "CC-04 : six cartes par matière, par nom, et le compte de toute la matière",
    inRollback(async () => {
      const { tle, maths } = await setup()
      for (const index of range(9))
        await createCourse({ name: `Cours ${index}`, subtitle: `Description ${index}`, level: tle, material: maths })
      await createCourse({ name: "Brouillon", level: tle, material: maths, status: "draft" })

      const result = await groups()
      expect(result.groups).toHaveLength(1)
      const group = defined(result.groups[0])
      expect([group.count, result.totalCount]).toEqual([9, 9])
      expect(names(group.cards)).toEqual(range(6).map((index) => `Cours ${index}`))
      expect(group.cards[0]).toEqual({
        slug: "cours-0",
        name: "Cours 0",
        subtitle: "Description 0",
        materialSlug: "mathematiques",
        levelSlug: "tle",
      })
    }),
  )

  test(
    "common dit si la portée compte un cours sans série",
    inRollback(async () => {
      const { tle, maths, philo } = await setup()
      await createCourse({ level: tle, material: maths, series: await createSeries("D") })
      expect((await groups()).common).toBe(false)
      await createCourse({ level: tle, material: philo })
      expect((await groups()).common).toBe(true)
    }),
  )

  test(
    "CC-05 : une série est visible avec un cours à elle ou commun, jamais par un brouillon",
    inRollback(async () => {
      const { tle, maths, philo } = await setup()
      const [c, d, a1] = [await createSeries("C"), await createSeries("D"), await createSeries("A1")]
      for (const series of [c, d, a1]) await linkLevelSeries(tle, series)
      await createCourse({ level: tle, material: maths, series: d })
      await createCourse({ level: tle, material: maths, series: c, status: "draft" })
      await createCourse({ level: tle, material: maths, series: await createSeries("E") })
      expect((await PublicCourses.seriesPairs()).map((pair) => pair.slice(0, 3))).toEqual([["tle", "d", "D"]])

      const updated_at = new Date("2026-10-01T08:00:00.000Z")
      await createCourse({ level: tle, material: philo, updated_at })
      const pairs = await PublicCourses.seriesPairs({ levelId: tle.id })
      expect(pairs.map(([, slug]) => slug)).toEqual(["a1", "c", "d"])
      expect(pairs[0]?.[3]).toEqual(updated_at)
    }),
  )

  test(
    "seriesPairs d'un niveau laisse les autres niveaux de côté",
    inRollback(async () => {
      const { tle, maths } = await setup()
      const other = await createLevel("1ère", 6)
      const series = await createSeries("D")
      await linkLevelSeries(other, series)
      await createCourse({ level: other, material: maths, series })

      expect(await PublicCourses.seriesPairs({ levelId: tle.id })).toEqual([])
      expect((await PublicCourses.seriesPairs()).map(([level]) => level)).toEqual(["1ere"])
    }),
  )
})

describe("PublicLevelsQuery", () => {
  test(
    "CC-01 : les niveaux d'un cours publié, par rang, avec leur compte, leur cycle et leurs séries visibles",
    inRollback(async () => {
      const { levels, materials, series } = await seedReferential()
      const material = fetch(materials, "mathematiques")
      await createCourse({ level: fetch(levels, "3eme"), material })
      await createCourse({ level: fetch(levels, "tle"), material, series: fetch(series, "d") })
      await createCourse({ level: fetch(levels, "tle"), material, status: "draft" })
      await createCourse({ level: fetch(levels, "5eme"), material, status: "archived" })

      expect(await new PublicLevelsQuery().levels()).toEqual([
        { slug: "3eme", name: "3ème", cycle: "first", count: 1, series: [] },
        { slug: "tle", name: "Tle", cycle: "second", count: 1, series: [["d", "D"]] },
      ])
      expect(await countQueries(() => new PublicLevelsQuery().levels())).toBe(2)
    }),
  )

  test(
    "CC-03 : l'espace d'un niveau, ses séries visibles et ses groupes, en trois requêtes",
    inRollback(async () => {
      const { levels, materials } = await seedReferential()
      const maths = fetch(materials, "mathematiques")
      await createCourse({ level: fetch(levels, "tle"), material: maths, name: "Suites" })
      await createCourse({ level: fetch(levels, "tle"), material: fetch(materials, "svt"), name: "Génétique" })
      await createCourse({ level: fetch(levels, "1ere"), material: maths, name: "Dérivées" })

      const space = defined(await new PublicLevelsQuery().space({ slug: "tle" }))
      expect(space).toMatchObject({ slug: "tle", name: "Tle", totalCount: 2 })
      expect(space.series).toEqual([
        ["a1", "A1"],
        ["a2", "A2"],
        ["c", "C"],
        ["d", "D"],
      ])
      expect(space.groups.map(({ material, cards }) => [material.slug, names(cards)])).toEqual([
        ["mathematiques", ["Suites"]],
        ["svt", ["Génétique"]],
      ])
      expect(await countQueries(() => new PublicLevelsQuery().space({ slug: "tle" }))).toBe(3)
    }),
  )

  test(
    "un niveau inconnu : null ; un niveau sans cours : un espace vide",
    inRollback(async () => {
      await seedReferential()
      expect(await new PublicLevelsQuery().space({ slug: "inconnu" })).toBeNull()
      expect(await new PublicLevelsQuery().space({ slug: "5eme" })).toEqual({
        slug: "5eme",
        name: "5ème",
        series: [],
        groups: [],
        totalCount: 0,
      })
    }),
  )
})

describe("PublicMaterialQuery", () => {
  type Attributes = Parameters<typeof createCourse>[0]
  const setup = async () => {
    const { levels, series, materials } = await seedReferential()
    return {
      series,
      course: (level: string, given: Attributes = {}) =>
        createCourse({ level: fetch(levels, level), material: fetch(materials, "mathematiques"), ...given }),
    }
  }
  const call = (filters: { level?: string; series?: string; page?: string | string[] } = {}) =>
    new PublicMaterialQuery().call({ slug: "mathematiques", ...filters })

  test(
    "les niveaux d'un cours de la matière, leurs comptes, et les cartes par niveau, en trois requêtes",
    inRollback(async () => {
      const { course } = await setup()
      await course("tle", { name: "Suites" })
      await course("3eme", { name: "Fractions" })
      await course("3eme", { name: "Calcul littéral" })
      await course("3eme", { name: "Brouillon", status: "draft" })

      const page = defined(await call())
      expect(page).toMatchObject({
        material: { slug: "mathematiques", name: "Mathématiques", category: "science" },
        levels: [
          ["3eme", "3ème", 2],
          ["tle", "Tle", 1],
        ],
        selectedLevel: null,
        selectedSeries: null,
        totalCount: 3,
        page: 1,
        pages: 1,
      })
      expect(page.groups.map(({ level, count, cards }) => [level.slug, count, names(cards)])).toEqual([
        ["3eme", 2, ["Calcul littéral", "Fractions"]],
        ["tle", 1, ["Suites"]],
      ])
      expect(await countQueries(() => call())).toBe(3)
    }),
  )

  test(
    "un niveau, puis une série : ses cours et les cours communs",
    inRollback(async () => {
      const { course, series } = await setup()
      await course("tle", { name: "Suites", series: fetch(series, "d") })
      await course("tle", { name: "Matrices", series: fetch(series, "c") })
      await course("tle", { name: "Logique" })

      expect(await call({ level: "tle" })).toMatchObject({ selectedLevel: { slug: "tle", name: "Tle" }, totalCount: 3 })
      const page = defined(await call({ level: "tle", series: "d" }))
      expect(page.groups.map(({ cards }) => names(cards))).toEqual([["Logique", "Suites"]])
      expect(page).toMatchObject({ selectedSeries: { slug: "d", name: "D" }, totalCount: 2 })
      expect(await countQueries(() => call({ level: "tle", series: "d" }))).toBe(4)
    }),
  )

  test(
    "un niveau publié entre les comptes et les cartes est rendu sans titre de groupe",
    inRollback(async () => {
      const { course } = await setup()
      await course("3eme", { name: "Fractions" })
      class Late extends PublicMaterialQuery {
        protected override async selection(...input: Parameters<PublicMaterialQuery["selection"]>) {
          const selected = await super.selection(...input)
          await course("tle", { name: "Suites" })
          return selected
        }
      }

      const page = defined(await new Late().call({ slug: "mathematiques" }))
      expect(page.groups.map(({ level, count, cards }) => [level.slug, level.name, count, names(cards)])).toEqual([
        ["3eme", "3ème", 1, ["Fractions"]],
        ["tle", null, null, ["Suites"]],
      ])
    }),
  )

  test(
    "24 cartes par page ; une page hors bornes ou forgée est ramenée à la plus proche",
    inRollback(async () => {
      const { course } = await setup()
      for (const index of range(30)) await course("tle", { name: `Cours ${String(index).padStart(2, "0")}` })

      const first = defined(await call())
      expect([first.groups[0]?.cards.length, first.page, first.pages]).toEqual([24, 1, 2])
      const last = defined(await call({ page: "7" }))
      expect([last.groups[0]?.cards[0]?.name, last.page]).toEqual(["Cours 24", 2])
      expect((await call({ page: ["2"] }))?.page).toBe(1)
    }),
  )

  test(
    "null : matière inconnue, niveau inconnu ou vide, série sans niveau, inconnue ou non rattachée",
    inRollback(async () => {
      const { course } = await setup()
      await course("tle")
      expect(await new PublicMaterialQuery().call({ slug: "inconnue" })).toBeNull()
      for (const filters of [
        { level: "inconnu" },
        { level: "3eme" },
        { series: "d" },
        { level: "tle", series: "inconnue" },
        { level: "tle", series: "a" },
        { level: "" },
      ]) {
        expect(await call(filters)).toBeNull()
      }
    }),
  )

  test(
    "une matière sans cours publié : ni niveau, ni groupe, une page vide",
    inRollback(async () => {
      await setup()
      expect(await call()).toMatchObject({ levels: [], groups: [], totalCount: 0, page: 1, pages: 1 })
    }),
  )
})

describe("PublicSeriesQuery", () => {
  const call = (levelSlug: string, seriesSlug: string) => new PublicSeriesQuery().call({ levelSlug, seriesSlug })

  test(
    "les cours de la série et les communs, les autres séries visibles, en trois requêtes",
    inRollback(async () => {
      const { levels, series, materials } = await seedReferential()
      const course = (name: string, own: string | null) =>
        createCourse({
          level: fetch(levels, "tle"),
          material: fetch(materials, "mathematiques"),
          name,
          series: own ? fetch(series, own) : null,
        })
      await course("Suites", "d")
      await course("Matrices", "c")
      await course("Logique", null)

      const result = defined(await call("tle", "d"))
      expect(result).toMatchObject({
        level: { slug: "tle", name: "Tle" },
        series: { slug: "d", name: "D" },
        siblings: [
          ["a1", "A1"],
          ["a2", "A2"],
          ["c", "C"],
        ],
        totalCount: 2,
        common: true,
      })
      expect(result.groups.map(({ cards }) => names(cards))).toEqual([["Logique", "Suites"]])
      expect(await countQueries(() => call("tle", "d"))).toBe(3)
    }),
  )

  test(
    "null pour un couple non rattaché ou inconnu ; un couple sans cours : ni groupe, ni autre série",
    inRollback(async () => {
      await seedReferential()
      for (const [level, series] of [
        ["6eme", "d"],
        ["tle", "inconnue"],
        ["inconnu", "d"],
      ] as const)
        expect(await call(level, series)).toBeNull()
      expect(await call("tle", "a1")).toMatchObject({ groups: [], siblings: [], totalCount: 0, common: false })
    }),
  )
})

test(
  "PublicSitemapQuery : niveaux, couples et matières d'un cours publié, avec leur date, en trois requêtes",
  inRollback(async () => {
    expect(await new PublicSitemapQuery().call()).toEqual({ levels: [], series: [], materials: [] })
    const { levels, series, materials } = await seedReferential()
    const { updated_at: at } = await createCourse({
      level: fetch(levels, "tle"),
      material: fetch(materials, "svt"),
      series: fetch(series, "c"),
    })
    await createCourse({ level: fetch(levels, "3eme"), material: fetch(materials, "philosophie"), status: "draft" })

    expect(await new PublicSitemapQuery().call()).toEqual({ levels: [["tle", at]], series: [["tle", "c", at]], materials: [["svt", at]] })
    expect(await countQueries(() => new PublicSitemapQuery().call())).toBe(3)
  }),
)
