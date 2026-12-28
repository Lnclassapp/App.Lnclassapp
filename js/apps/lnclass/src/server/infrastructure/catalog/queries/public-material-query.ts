import { db } from "@lnclass/db"
import { CourseCatalogQuery, clampPage, type PageParam } from "./course-catalog-query.ts"
import { type PublicCourseCard, PublicCourses, type PublicCoursesScope, type PublicMaterial } from "./public-courses.ts"

export type PublicNamed = { slug: string; name: string }
/** count : cours du niveau dans la matière (sans le filtre de série) ; cards : ceux de la page demandée. */
export type PublicMaterialGroup = { level: { slug: string; name: string | null }; count: number | null; cards: PublicCourseCard[] }
/** levels : les niveaux qui ont au moins un cours publié de la matière, par rang ; groups : ceux de la page, dans le même ordre. */
export type PublicMaterialPage = {
  material: PublicMaterial
  levels: [slug: string, name: string, count: number][]
  selectedLevel: PublicNamed | null
  selectedSeries: PublicNamed | null
  groups: PublicMaterialGroup[]
  totalCount: number
  page: number
  pages: number
}

type LevelCount = { id: number; slug: string; name: string; count: number }
type Filters = { level: string | null; series: string | null }
type Selection = {
  scope: PublicCoursesScope
  totalCount: number
  selectedLevel: PublicNamed | null
  selectedSeries: PublicNamed | null
}

/** La page publique d'une matière (/matieres/:slug) : filtres de niveau et de série, 24 cartes par page groupées par niveau. */
export class PublicMaterialQuery {
  static readonly PER_PAGE = CourseCatalogQuery.PER_PAGE

  /** null (404) : matière inconnue ; niveau inconnu ou sans cours de la matière ; série sans niveau, inconnue ou non rattachée au
   * niveau. Trois requêtes (la matière, les comptes par niveau, la page), une de plus avec une série. */
  async call(input: { slug: string; level?: string | null; series?: string | null; page?: PageParam }): Promise<PublicMaterialPage | null> {
    const found = await db()
      .selectFrom("materials")
      .where("slug", "=", input.slug)
      .select(["id", "slug", "name", "category"])
      .executeTakeFirst()
    if (!found) return null
    const { id, ...material } = found
    const courses = PublicCourses.scope().where("courses.material_id", "=", id)
    const counts = await courses
      .groupBy("levels.id")
      .orderBy("levels.position")
      .select((eb) => ["levels.id", "levels.slug", "levels.name", eb.fn.countAll<number>().as("count")])
      .execute()
    const selection = await this.selection(courses, counts, { level: input.level ?? null, series: input.series ?? null })
    if (!selection) return null
    const { scope, ...selected } = selection
    const { page, pages } = clampPage(input.page ?? 1, selected.totalCount, PublicMaterialQuery.PER_PAGE)
    const cards = await scope
      .orderBy("levels.position")
      .orderBy("courses.name")
      .orderBy("courses.id")
      .offset((page - 1) * PublicMaterialQuery.PER_PAGE)
      .limit(PublicMaterialQuery.PER_PAGE)
      .select(["courses.slug", "courses.name", "courses.subtitle", "materials.slug as materialSlug", "levels.slug as levelSlug"])
      .execute()
    const levels = counts.map(({ slug, name, count }): [string, string, number] => [slug, name, count])
    return { material, levels, ...selected, groups: this.groups(cards, counts), page, pages }
  }

  /** Une série sans niveau ne trouve aucun niveau : null. */
  protected async selection(scope: PublicCoursesScope, counts: LevelCount[], { level, series }: Filters): Promise<Selection | null> {
    if (level === null && series === null) {
      return { scope, totalCount: counts.reduce((sum, { count }) => sum + count, 0), selectedLevel: null, selectedSeries: null }
    }
    const found = counts.find(({ slug }) => slug === level)
    if (!found) return null
    const selectedLevel = { slug: found.slug, name: found.name }
    const ofLevel = scope.where("courses.level_id", "=", found.id)
    if (series === null) return { scope: ofLevel, totalCount: found.count, selectedLevel, selectedSeries: null }
    // La série et le nombre de ses cours en une requête.
    const linked = await db()
      .selectFrom("level_series")
      .innerJoin("series", "series.id", "level_series.series_id")
      .where("level_series.level_id", "=", found.id)
      .where("series.slug", "=", series)
      .select((eb) => [
        "series.id",
        "series.slug",
        "series.name",
        ofLevel
          .where(PublicCourses.ofSeries(eb.ref("series.id")))
          .select((count) => count.fn.countAll<number>().as("count"))
          .as("totalCount"),
      ])
      .executeTakeFirst()
    if (!linked) return null
    return {
      scope: ofLevel.where(PublicCourses.ofSeries(linked.id)),
      totalCount: linked.totalCount ?? 0,
      selectedLevel,
      selectedSeries: { slug: linked.slug, name: linked.name },
    }
  }

  /** Un niveau publié entre la requête des comptes et celle des cartes n'est pas dans les comptes : son groupe n'a ni nom ni compte. */
  private groups(cards: PublicCourseCard[], counts: LevelCount[]): PublicMaterialGroup[] {
    return [...Map.groupBy(cards, (card) => card.levelSlug)].map(([slug, list]) => {
      const level = counts.find((count) => count.slug === slug)
      return { level: { slug, name: level?.name ?? null }, count: level?.count ?? null, cards: list }
    })
  }
}
