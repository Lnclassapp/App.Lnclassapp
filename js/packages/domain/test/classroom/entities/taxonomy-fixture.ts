import { Level } from "../../../src/catalog/entities/level.ts"
import { Material } from "../../../src/catalog/entities/material.ts"
import { Series } from "../../../src/catalog/entities/series.ts"
import { TaxonomyLookup } from "../../../src/catalog/entities/taxonomy-lookup.ts"
import { ClassroomPlan, type ClassroomPlanEntry } from "../../../src/classroom/entities/classroom-plan.ts"

type SeriesByLevel = Readonly<Record<string, readonly string[]>>
type PlanConfig = number | { readonly perSeries: number } | Readonly<Record<string, number>>

const LEVELS = [
  ["6ème", "6eme", "first"],
  ["5ème", "5eme", "first"],
  ["4ème", "4eme", "first"],
  ["3ème", "3eme", "first"],
  ["2nde", "2nde", "second"],
  ["1ère", "1ere", "second"],
  ["Tle", "tle", "second"],
] as const
const SERIES = ["A", "A1", "A2", "C", "D"] as const
const PAIRS: SeriesByLevel = { "2nde": ["a", "c"], "1ere": ["a1", "a2", "c", "d"], tle: ["a1", "a2", "c", "d"] }

/** Le barème écrit en base par la migration FillClassroomPlanEntries. */
const PLAN: Readonly<Record<string, readonly (readonly [string, PlanConfig])[]>> = {
  public: [
    ["6eme", 4],
    ["5eme", 4],
    ["4eme", 10],
    ["3eme", 10],
    ["2nde", { perSeries: 6 }],
    ["1ere", { perSeries: 6 }],
    ["tle", { c: 2, d: 6, a1: 3, a2: 2 }],
  ],
  private: [
    ["6eme", 2],
    ["5eme", 2],
    ["4eme", 4],
    ["3eme", 4],
    ["2nde", { perSeries: 3 }],
    ["1ere", { perSeries: 3 }],
    ["tle", { c: 1, d: 3, a1: 2, a2: 2 }],
  ],
}

/** Le référentiel de développement et son barème : niveaux 1 à 7, séries 101 à 105. */
export const TaxonomyFixture = {
  PAIRS,

  lookup({ pairs = PAIRS, empty = false }: { pairs?: SeriesByLevel; empty?: boolean } = {}): TaxonomyLookup {
    const levels = empty ? [] : LEVELS.map(([name, slug, cycle], index) => new Level({ id: index + 1, name, slug, position: index, cycle }))
    const series = SERIES.map((name, index) => new Series({ id: index + 101, name, slug: name.toLowerCase() }))
    return new TaxonomyLookup({
      levels,
      series,
      materials: [new Material({ id: 201, name: "Physique-Chimie", slug: "physique-chimie", shortname: "PC", category: "science" })],
      pairs: levels.flatMap((level) =>
        series.filter(({ slug }) => pairs[level.slug]?.includes(slug)).map(({ id }) => [level.id, id] as const),
      ),
    })
  },

  plan(lookup: TaxonomyLookup = TaxonomyFixture.lookup()): ClassroomPlan {
    const entries = Object.entries(PLAN).flatMap(([schoolType, levels]) =>
      levels.flatMap(([slug, config]) => entriesOf(lookup, schoolType, slug, config)),
    )
    return new ClassroomPlan({ entries })
  },
}

function entriesOf(lookup: TaxonomyLookup, schoolType: string, levelSlug: string, config: PlanConfig): ClassroomPlanEntry[] {
  const level = lookup.level(levelSlug)
  if (level === null) return []
  if (typeof config === "number") return [{ schoolType, levelId: level.id, seriesId: null, count: config }]

  return lookup.seriesFor(level.id).flatMap(({ id, slug }) => {
    const count = "perSeries" in config ? config.perSeries : (config as Readonly<Record<string, number>>)[slug]
    return count === undefined ? [] : [{ schoolType, levelId: level.id, seriesId: id, count }]
  })
}
