import { PublicCourses } from "./public-courses.ts"

/** lastmod : le updated_at le plus récent des cours publiés. Niveaux par rang, matières dans l'ordre du programme. */
export type PublicSitemapResult = {
  levels: [slug: string, lastmod: Date][]
  series: [levelSlug: string, seriesSlug: string, lastmod: Date][]
  materials: [slug: string, lastmod: Date][]
}

/** Les adresses du catalogue public pour /sitemap.xml : trois requêtes, quel que soit le nombre de cours. */
export class PublicSitemapQuery {
  async call(): Promise<PublicSitemapResult> {
    const levels = await PublicCourses.scope()
      .groupBy("levels.id")
      .orderBy("levels.position")
      .select((eb) => ["levels.slug", eb.fn.max<Date>("courses.updated_at").as("lastmod")])
      .execute()
    const series = await PublicCourses.seriesPairs()
    const materials = await PublicCourses.scope()
      .groupBy("materials.id")
      .orderBy(PublicCourses.MATERIAL_ORDER)
      .select((eb) => ["materials.slug", eb.fn.max<Date>("courses.updated_at").as("lastmod")])
      .execute()
    return {
      levels: levels.map(({ slug, lastmod }) => [slug, lastmod]),
      series: series.map(([level, slug, , lastmod]) => [level, slug, lastmod]),
      materials: materials.map(({ slug, lastmod }) => [slug, lastmod]),
    }
  }
}
