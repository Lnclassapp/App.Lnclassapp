import type { Level } from "../../catalog/entities/level.ts"
import type { Series } from "../../catalog/entities/series.ts"
import type { TaxonomyLookup } from "../../catalog/entities/taxonomy-lookup.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Niveau et série d'une nouvelle classe, contrôlés comme à la génération : collège = premier cycle, couple ouvert (ADR-0030, 0059). */
export class Placement {
  readonly level: Level
  readonly series: Series | null

  constructor({ level, series }: { level: Level; series: Series | null }) {
    this.level = level
    this.series = series
  }

  /** → invalid { level_slug: […] } | { series_slug: […] } */
  static resolve({
    school,
    levelSlug,
    seriesSlug,
    lookup,
  }: {
    school: { readonly cycle: string }
    levelSlug: string | null
    seriesSlug: string | null
    lookup: TaxonomyLookup
  }): Result<Placement> {
    const level = levelSlug === null ? null : lookup.level(levelSlug)
    if (!level) return failure("invalid", { level_slug: ["inclusion"] })
    if (school.cycle === "first" && !level.isFirstCycle) return failure("invalid", { level_slug: ["not_allowed"] })

    const series = seriesSlug === null ? null : (lookup.findSeries(seriesSlug) ?? null)
    const error = seriesError(seriesSlug, series, level, lookup)
    if (error !== null) return failure("invalid", { series_slug: [error] })

    return success(new Placement({ level, series }))
  }

  get ids(): { readonly levelId: number; readonly seriesId: number | null } {
    return { levelId: this.level.id, seriesId: this.series?.id ?? null }
  }
}

/** Une classe d'un niveau à séries en porte une, ouverte à ce niveau ; un niveau sans série n'en prend pas. */
function seriesError(slug: string | null, series: Series | null, level: Level, lookup: TaxonomyLookup): string | null {
  if (slug === null) return lookup.seriesFor(level.id).length > 0 ? "blank" : null
  if (series === null) return "inclusion"
  return lookup.isPair(level.id, series.id) ? null : "not_allowed"
}
