import { db } from "@lnclass/db"
import { type PublicCourseGroup, PublicCourses } from "./public-courses.ts"

export type PublicSeriesName = [slug: string, name: string]
/** series : les séries visibles du niveau. */
export type PublicLevel = { slug: string; name: string; cycle: string; count: number; series: PublicSeriesName[] }
export type PublicLevelSpace = {
  slug: string
  name: string
  series: PublicSeriesName[]
  groups: PublicCourseGroup[]
  totalCount: number
}

/** La liste publique des niveaux (/niveaux) et l'Espace Niveau (/niveaux/:slug). */
export class PublicLevelsQuery {
  /** Les niveaux qui ont au moins un cours publié, par rang. Deux requêtes. */
  async levels(): Promise<PublicLevel[]> {
    const series = Map.groupBy(await PublicCourses.seriesPairs(), ([level]) => level)
    const rows = await PublicCourses.scope()
      .groupBy("levels.id")
      .orderBy("levels.position")
      .select((eb) => ["levels.slug", "levels.name", "levels.cycle", eb.fn.countAll<number>().as("count")])
      .execute()
    return rows.map((level) => ({ ...level, series: (series.get(level.slug) ?? []).map(([, slug, name]) => [slug, name]) }))
  }

  /** null : niveau inconnu. Trois requêtes : le niveau, ses séries visibles, ses cours par matière. */
  async space({ slug }: { slug: string }): Promise<PublicLevelSpace | null> {
    const level = await db().selectFrom("levels").where("slug", "=", slug).select(["id", "slug", "name"]).executeTakeFirst()
    if (!level) return null
    const { groups, totalCount } = await PublicCourses.groupsByMaterial(PublicCourses.scope().where("courses.level_id", "=", level.id))
    const series = await PublicCourses.seriesPairs({ levelId: level.id })
    return { slug: level.slug, name: level.name, series: series.map(([, slug, name]) => [slug, name]), groups, totalCount }
  }
}
