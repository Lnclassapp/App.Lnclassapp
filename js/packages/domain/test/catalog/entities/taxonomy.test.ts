import { describe, expect, it } from "vitest"
import { BaseReferential } from "../../../src/catalog/entities/base-referential.ts"
import { Level } from "../../../src/catalog/entities/level.ts"
import { LevelAudience } from "../../../src/catalog/entities/level-audience.ts"
import { Material } from "../../../src/catalog/entities/material.ts"
import { Series } from "../../../src/catalog/entities/series.ts"
import { Slug } from "../../../src/catalog/entities/slug.ts"
import { TaxonomyLookup } from "../../../src/catalog/entities/taxonomy-lookup.ts"
import { V3ProgrammeLevels } from "../../../src/catalog/entities/v3-programme-levels.ts"
import { taxonomy } from "./fixtures.ts"

/** Niveaux, séries, matières et leur référentiel. */
describe("Level", () => {
  const build = (changes = {}) => new Level({ id: 1, slug: "tle", name: " Tle ", position: 6, cycle: "second", ...changes })

  it("un niveau complet est valide", () => {
    const level = build()
    expect([level.isValid, level.name, level.isFirstCycle]).toEqual([true, "Tle", false])
    expect(build({ cycle: "first" }).isFirstCycle).toBe(true)
  })

  it.each([{ name: null }, { name: "a".repeat(21) }, { position: 1.5 }, { position: -1 }, { cycle: "both" }])("refuse %j", (changes) =>
    expect(build(changes).isValid).toBe(false),
  )

  it("les slugs figés de la génération des classes", () => {
    expect(Level.SLUGS).toEqual(["6eme", "5eme", "4eme", "3eme", "2nde", "1ere", "tle"])
    expect(Series.SLUGS).toEqual(["a", "a1", "a2", "c", "d"])
  })
})

it("Series : nom obligatoire, 10 caractères au plus", () => {
  const a1 = new Series({ slug: "a1", name: " A1 " })
  expect([a1.isValid, a1.name]).toEqual([true, "A1"])
  for (const name of [null, "a".repeat(11)]) expect(new Series({ name }).isValid).toBe(false)
})

describe("Material", () => {
  const build = (changes = {}) => new Material({ name: " SVT ", shortname: " SVT ", category: "science", ...changes })

  it("une matière complète est valide et garde sa casse", () => {
    const material = build()
    expect([material.isValid, material.name, material.shortname]).toEqual([true, "SVT", "SVT"])
  })

  it.each([{ category: "sport" }, { name: null, shortname: null }, { name: "a".repeat(41) }, { shortname: "a".repeat(11) }])(
    "refuse %j",
    (changes) => expect(build(changes).isValid).toBe(false),
  )

  it("la catégorie est obligatoire", () => expect(build({ category: null }).errors.toRecord()).toEqual({ category: ["inclusion"] }))
})

describe("LevelAudience", () => {
  const [TLE, SECONDE, D, C] = [7, 5, 40, 41]
  const reads = (audience: LevelAudience, levelId: number, seriesId: number | null) => audience.covers({ levelId, seriesId })

  it("un élève de Tle D lit la Tle D et la Tle sans série, jamais la Tle C ni un autre niveau", () => {
    const audience = new LevelAudience({ pairs: [[TLE, D]] })
    expect([reads(audience, TLE, D), reads(audience, TLE, null)]).toEqual([true, true])
    expect([reads(audience, TLE, C), reads(audience, SECONDE, null)]).toEqual([false, false])
  })

  it("une classe sans série ne lit que les cours sans série ; deux classes, l'union des deux", () => {
    expect(reads(new LevelAudience({ pairs: [[SECONDE, null]] }), SECONDE, D)).toBe(false)
    const audience = new LevelAudience({
      pairs: [
        [SECONDE, null],
        [TLE, D],
        [TLE, D],
      ],
    })
    expect([reads(audience, SECONDE, null), reads(audience, TLE, D)]).toEqual([true, true])
    expect(audience.pairs).toEqual([
      [SECONDE, null],
      [TLE, D],
    ])
  })

  it("sans classe, l'élève ne lit rien", () => {
    expect([LevelAudience.none().isEmpty, reads(LevelAudience.none(), TLE, null)]).toEqual([true, false])
    expect(new LevelAudience({ pairs: [[TLE, D]] }).isEmpty).toBe(false)
  })
})

describe("TaxonomyLookup", () => {
  const lookup = taxonomy()
  const levelId = (slug: string) => lookup.level(slug)?.id ?? 0
  const seriesId = (slug: string) => lookup.findSeries(slug)?.id ?? 0

  it("retrouve niveaux et séries par slug", () => {
    expect([lookup.level("tle")?.name, lookup.findSeries("a1")?.name]).toEqual(["Tle", "A1"])
    expect([lookup.level("terminale"), lookup.findSeries("b")]).toEqual([null, null])
  })

  it("résout un nom saisi, par slug ou par nom", () => {
    expect([lookup.resolveLevel("TLE")?.slug, lookup.resolveLevel("1ère")?.slug, lookup.resolveSeries(" D ")?.slug]).toEqual([
      "tle",
      "1ere",
      "d",
    ])
    expect(lookup.resolveLevel(null)).toBeNull()
  })

  it("résout une matière par son nom, son slug ou son abrégé", () => {
    expect(["Physique Chimie", "pc", "Chimie"].map((name) => lookup.resolveMaterial(name)?.id)).toEqual([201, 201, undefined])
  })

  it("connaît les couples niveau–série", () => {
    expect(["d", "a"].map((slug) => lookup.isPair(levelId("tle"), seriesId(slug)))).toEqual([true, false])
    const series = (slug: string) => lookup.seriesFor(levelId(slug)).map((item) => item.slug)
    expect([series("tle"), series("2nde"), series("3eme")]).toEqual([["a1", "a2", "c", "d"], ["a", "c"], []])
  })

  it("un slug n'est jamais masqué par le nom d'un autre élément", () => {
    const levels = [
      new Level({ id: 1, slug: "a", name: "B" }),
      new Level({ id: 2, slug: "b", name: "A" }),
      new Level({ id: 3, slug: "c", name: null }),
    ]
    const crossed = new TaxonomyLookup({ levels, series: [], materials: [], pairs: [] })
    expect(["a", "b", "c"].map((name) => crossed.resolveLevel(name)?.id)).toEqual([1, 2, 3])
  })
})

describe("BaseReferential", () => {
  it("sept niveaux dans l'ordre du programme, les séries du lycée et six matières", () => {
    expect(BaseReferential.LEVELS.map(({ name, cycle, position }) => [name, cycle, position])).toEqual([
      ["6ème", "first", 1],
      ["5ème", "first", 2],
      ["4ème", "first", 3],
      ["3ème", "first", 4],
      ["2nde", "second", 5],
      ["1ère", "second", 6],
      ["Tle", "second", 7],
    ])
    expect(BaseReferential.SERIES_BY_LEVEL).toEqual({ "2nde": ["A", "C"], "1ère": ["A1", "A2", "C", "D"], Tle: ["A1", "A2", "C", "D"] })
    const names = ["Mathématiques", "Physique-Chimie", "SVT", "Français", "Histoire-Géographie", "Philosophie"]
    expect(BaseReferential.MATERIALS.map(({ name }) => name)).toEqual(names)
    expect(BaseReferential.MATERIALS[0]).toMatchObject({ shortname: "Maths", category: "science" })
  })

  it("les matières du programme : les six de la base et l'EDHC", () =>
    expect(BaseReferential.PROGRAMME_MATERIALS).toEqual([
      ...BaseReferential.MATERIALS,
      { name: "EDHC", shortname: "EDHC", category: "other" },
    ]))
})

describe("V3ProgrammeLevels", () => {
  const PROGRAMME = "tle tle-a1 tle-a2 tle-c tle-d 1ere 1ere-a1 1ere-a2 1ere-c 1ere-d 2nde 2nde-a 2nde-c 4eme 5eme 6eme".split(" ")
  it.each(PROGRAMME)("%s est du programme", (folder) => expect(V3ProgrammeLevels.include(folder)).toBe(true))
  it.each(["3eme", "tle-x", "tlec", "1ere-", "../tle", "TLE", "", null])("%j n'en est pas", (folder) =>
    expect(V3ProgrammeLevels.include(folder)).toBe(false),
  )
})

describe("Slug.unique", () => {
  it("dérive le slug du nom et le réserve", () => {
    const taken = new Set<string>()
    expect(Slug.unique("Génétique humaine", { taken })).toBe("genetique-humaine")
    expect(taken).toContain("genetique-humaine")
  })

  it("suffixe -2, -3… en cas de collision", () => {
    const taken = new Set(["svt", "svt-2"])
    expect([Slug.unique("SVT", { taken }), Slug.unique("SVT", { taken })]).toEqual(["svt-3", "svt-4"])
  })
})
