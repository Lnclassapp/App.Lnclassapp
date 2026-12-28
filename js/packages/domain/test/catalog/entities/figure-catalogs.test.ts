import { expect, it } from "vitest"
import { FigureCatalogs } from "../../../src/catalog/entities/figure-catalogs.ts"
import { type FigureKindName, FigureKinds } from "../../../src/catalog/entities/figure-kinds.ts"

const { areas, places, parts, MAP_BASES, PLATES } = FigureCatalogs
const without = (ids: readonly string[], ...removed: string[]) => ids.filter((id) => !removed.includes(id))
const choicesOf = (kind: FigureKindName, param: string) => {
  const found = FigureKinds.fetch(kind).params.get(param)
  return found?.type === "enum" ? [...found.values].sort() : null
}

it("trois fonds de carte, ceux que la figure propose", () => {
  expect([...MAP_BASES.keys()].sort()).toEqual(["africa", "cote_d_ivoire", "world"])
  expect(choicesOf("map", "base")).toEqual([...MAP_BASES.keys()].sort())
})

it("la Côte d'Ivoire : 14 districts et 4 zones naturelles", () => {
  expect(areas("cote_d_ivoire")).toHaveLength(18)
  expect(without(areas("cote_d_ivoire"), "dense_forest", "savanna", "coastal_strip", "mountain_west")).toHaveLength(14)
  expect(places("cote_d_ivoire")).toContain("kossou")
})

it("l'Afrique : 54 États et 54 capitales", () => {
  expect(areas("africa")).toHaveLength(54)
  const others = ["abidjan", "lagos", "johannesburg", "casablanca", "alexandria", "mombasa", "douala", "suez"]
  expect(without(places("africa"), ...others)).toHaveLength(54)
})

it("le monde : 174 pays et 6 continents, sans Antarctique", () => {
  const world = areas("world")
  expect(world).toHaveLength(180)
  expect(without(world, "africa", "asia", "europe", "north_america", "south_america", "oceania")).toHaveLength(174)
  for (const absent of ["ata", "cyn", "sol"]) expect(world).not.toContain(absent)
})

it("aucun identifiant n'est répété", () => {
  for (const ids of [...[...MAP_BASES.values()].flatMap((base) => [base.areas, base.places]), ...PLATES.values()])
    expect(new Set(ids).size).toBe(ids.length)
})

it("onze planches, celles que la figure propose, et leur nombre de parties", () => {
  const sizes = {
    ...{ blood_smear: 6, digestive_system: 11, double_circulation: 8, dynamometer: 7, electrolyser: 9, eudiometer: 7 },
    ...{ female_reproductive_system: 7, heart: 12, hiv_virus: 7, root_hairs: 9, soil_profile: 6 },
  }
  expect(Object.fromEntries([...PLATES].map(([plate, ids]) => [plate, ids.length]))).toEqual(sizes)
  expect(choicesOf("plate", "plate")).toEqual([...PLATES.keys()].sort())
})

it.each([
  ["dynamometer", "ring tube spring scale pointer hook load"],
  ["electrolyser", "generator vessel electrolyte anode cathode oxygen_tube hydrogen_tube oxygen hydrogen"],
  ["eudiometer", "tube scale electrodes spark gas_mixture water trough"],
  ["female_reproductive_system", "ovary oviduct infundibulum uterus endometrium cervix vagina"],
])("les parties de %s, dans l'ordre du dessin", (plate, ids) => expect(parts(plate)).toEqual(ids.split(" ")))

it("un nom inconnu n'a ni aire, ni lieu, ni partie", () =>
  expect([areas("moon"), places(null), parts("skeleton"), parts(null)]).toEqual([[], [], [], []]))
