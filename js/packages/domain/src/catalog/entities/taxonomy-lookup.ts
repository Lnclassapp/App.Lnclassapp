import type { Level } from "./level.ts"
import type { Material } from "./material.ts"
import { parameterize } from "./ruby-text.ts"
import type { Series } from "./series.ts"

/** Index en mémoire du référentiel, pour générer les classes et résoudre les imports sans requête. */
export class TaxonomyLookup {
  readonly levels: readonly Level[]
  readonly series: readonly Series[]
  readonly materials: readonly Material[]
  readonly #pairs: ReadonlySet<string>
  readonly #levelsByKey: ReadonlyMap<string, Level>
  readonly #seriesByKey: ReadonlyMap<string, Series>
  readonly #materialsByKey: ReadonlyMap<string, Material>

  /** pairs : couples [levelId, seriesId] de level_series. */
  constructor(input: {
    levels: readonly Level[]
    series: readonly Series[]
    materials: readonly Material[]
    pairs: Iterable<readonly [levelId: number, seriesId: number]>
  }) {
    this.levels = input.levels
    this.series = input.series
    this.materials = input.materials
    this.#pairs = new Set([...input.pairs].map((pair) => pair.join(":")))
    this.#levelsByKey = index(input.levels, (level) => [level.slug, level.name])
    this.#seriesByKey = index(input.series, (item) => [item.slug, item.name])
    this.#materialsByKey = index(input.materials, (material) => [material.slug, material.name, material.shortname])
  }

  level(slug: string): Level | null {
    return this.levels.find((level) => level.slug === slug) ?? null
  }

  findSeries(slug: string): Series | null {
    return this.series.find((item) => item.slug === slug) ?? null
  }

  /** Un nom saisi (« Physique Chimie ») est comparé après parameterize aux slugs, noms et abrégés. */
  resolveLevel(name: string | null): Level | null {
    return this.#levelsByKey.get(parameterize(name ?? "")) ?? null
  }

  resolveSeries(name: string | null): Series | null {
    return this.#seriesByKey.get(parameterize(name ?? "")) ?? null
  }

  resolveMaterial(name: string | null): Material | null {
    return this.#materialsByKey.get(parameterize(name ?? "")) ?? null
  }

  isPair(levelId: number, seriesId: number | null): boolean {
    return this.#pairs.has(`${levelId}:${seriesId}`)
  }

  seriesFor(levelId: number): Series[] {
    return this.series.filter((item) => this.isPair(levelId, item.id))
  }
}

/** Tous les slugs d'abord, puis les autres clés : un nom ne masque jamais le slug d'un autre élément. */
const index = <Item>(items: readonly Item[], keysOf: (item: Item) => readonly (string | null)[]): Map<string, Item> => {
  const keys = items.map((item) => keysOf(item).flatMap((key) => (key === null ? [] : [parameterize(key)])))
  const found = new Map<string, Item>()
  for (let rank = 0; rank < Math.max(0, ...keys.map((list) => list.length)); rank++) {
    items.forEach((item, at) => {
      const key = keys[at]?.[rank]
      if (key !== undefined && !found.has(key)) found.set(key, item)
    })
  }
  return found
}
