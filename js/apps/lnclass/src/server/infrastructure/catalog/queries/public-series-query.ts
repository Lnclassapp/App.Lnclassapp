import { db } from "@lnclass/db"
import { type PublicCourseGroup, PublicCourses } from "./public-courses.ts"
import type { PublicSeriesName } from "./public-levels-query.ts"
import type { PublicNamed } from "./public-material-query.ts"

/** siblings : les autres séries visibles du niveau ; common : au moins un cours sans série parmi les cours de la page. */
export type PublicSeriesResult = {
  level: PublicNamed
  series: PublicNamed
  siblings: PublicSeriesName[]
  groups: PublicCourseGroup[]
  totalCount: number
  common: boolean
}

/** La page publique d'un niveau et de sa série (/niveaux/:niveau/:serie) : cours de la série et cours communs, par matière. */
export class PublicSeriesQuery {
  /** null : un couple absent de level_series. Trois requêtes : le couple, les séries visibles du niveau, les cours par matière. */
  async call({ levelSlug, seriesSlug }: { levelSlug: string; seriesSlug: string }): Promise<PublicSeriesResult | null> {
    const pair = await db()
      .selectFrom("level_series")
      .innerJoin("levels", "levels.id", "level_series.level_id")
      .innerJoin("series", "series.id", "level_series.series_id")
      .where("levels.slug", "=", levelSlug)
      .where("series.slug", "=", seriesSlug)
      .select([
        "levels.id as levelId",
        "series.id as seriesId",
        "levels.slug as levelSlug",
        "levels.name as levelName",
        "series.slug as seriesSlug",
        "series.name as seriesName",
      ])
      .executeTakeFirst()
    if (!pair) return null
    const visible = await PublicCourses.seriesPairs({ levelId: pair.levelId })
    const siblings = visible.map(([, slug, name]): PublicSeriesName => [slug, name]).filter(([slug]) => slug !== pair.seriesSlug)
    const courses = PublicCourses.scope().where("courses.level_id", "=", pair.levelId).where(PublicCourses.ofSeries(pair.seriesId))
    return {
      level: { slug: pair.levelSlug, name: pair.levelName },
      series: { slug: pair.seriesSlug, name: pair.seriesName },
      siblings,
      ...(await PublicCourses.groupsByMaterial(courses)),
    }
  }
}
