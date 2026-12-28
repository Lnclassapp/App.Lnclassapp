import { db, sql } from "@lnclass/db"
import type { Expression, SqlBool } from "kysely"
import { CourseCatalogQuery } from "./course-catalog-query.ts"

/** Ce qu'une page publique montre d'un cours : son nom et sa description, jamais son statut ni son contenu (ADR-0099 §4.1). */
export type PublicCourseCard = { slug: string; name: string; subtitle: string | null; materialSlug: string; levelSlug: string }
export type PublicMaterial = { slug: string; name: string; category: string }
/** count : cours de la matière dans la portée ; cards : les PER_GROUP premiers, par nom. */
export type PublicCourseGroup = { material: PublicMaterial; count: number; cards: PublicCourseCard[] }
/** common : la portée compte au moins un cours sans série (UDR-0115 §3.2). */
export type PublicCourseGroups = { groups: PublicCourseGroup[]; totalCount: number; common: boolean }
export type PublicSeriesPair = [levelSlug: string, seriesSlug: string, seriesName: string, lastmod: Date]

const PER_GROUP = 6
const { MATERIAL_ORDER } = CourseCatalogQuery

/** La seule portée lue par les pages publiques : jamais un brouillon ni un archivé, filtré en SQL (ADR-0099 §4.2). */
const scope = () =>
  db()
    .selectFrom("courses")
    .innerJoin("levels", "levels.id", "courses.level_id")
    .innerJoin("materials", "materials.id", "courses.material_id")
    .where("courses.status", "=", "published")

export type PublicCoursesScope = ReturnType<typeof scope>

/** Les cours du niveau pour une série : ceux de la série et ceux sans série (la règle d'AudienceFilter). */
const ofSeries = (seriesId: number | Expression<number>) => sql<SqlBool>`(courses.series_id IS NULL OR courses.series_id = ${seriesId})`

/** Au moins un cours publié : le lien « Les cours par niveau » du pied de la homepage (UDR-0113 §3.9). */
async function any(): Promise<boolean> {
  return (await scope().select("courses.id").limit(1).executeTakeFirst()) !== undefined
}

/** relation : une restriction de `scope`. Une requête : les PER_GROUP premiers cours de chaque matière et leur nombre, par fenêtres SQL. */
async function groupsByMaterial(relation: PublicCoursesScope): Promise<PublicCourseGroups> {
  const ranked = relation.select([
    "courses.id",
    "courses.slug",
    "courses.name",
    "courses.subtitle",
    "materials.slug as material_slug",
    "levels.slug as level_slug",
    "materials.name as material_name",
    "materials.category as material_category",
    "materials.position as material_position",
    sql<number>`ROW_NUMBER() OVER (PARTITION BY courses.material_id ORDER BY courses.name, courses.id)`.as("material_rank"),
    sql<number>`COUNT(*) OVER (PARTITION BY courses.material_id)`.as("material_count"),
    sql<boolean>`BOOL_OR(courses.series_id IS NULL) OVER ()`.as("common"),
  ])
  const rows = await db()
    .selectFrom(ranked.as("ranked"))
    .where("ranked.material_rank", "<=", PER_GROUP)
    .orderBy(sql`ranked.material_position ASC NULLS LAST, ranked.material_name, ranked.name, ranked.id`)
    .selectAll()
    .execute()
  const groups = [...Map.groupBy(rows, (row) => row.material_slug).values()].flatMap((cards) => {
    const [first] = cards
    if (!first) return []
    return {
      material: { slug: first.material_slug, name: first.material_name, category: first.material_category },
      count: first.material_count,
      cards: cards.map(({ slug, name, subtitle, material_slug, level_slug }) => ({
        slug,
        name,
        subtitle,
        materialSlug: material_slug,
        levelSlug: level_slug,
      })),
    }
  })
  return { groups, totalCount: groups.reduce((sum, { count }) => sum + count, 0), common: rows.some(({ common }) => common) }
}

/** Séries visibles d'un niveau (null : de tous) : rattachées et portant au moins un cours publié, propre ou commun ; par rang du
 * niveau puis nom de la série. Une requête. */
async function seriesPairs({ levelId = null }: { levelId?: number | null } = {}): Promise<PublicSeriesPair[]> {
  let pairs = db()
    .selectFrom("level_series")
    .innerJoin("levels", "levels.id", "level_series.level_id")
    .innerJoin("series", "series.id", "level_series.series_id")
    .innerJoin(scope().select(["courses.level_id", "courses.series_id", "courses.updated_at"]).as("published"), (join) =>
      join
        .onRef("published.level_id", "=", "level_series.level_id")
        .on((eb) => eb.or([eb("published.series_id", "=", eb.ref("level_series.series_id")), eb("published.series_id", "is", null)])),
    )
  if (levelId !== null) pairs = pairs.where("level_series.level_id", "=", levelId)
  const rows = await pairs
    .groupBy(["levels.id", "series.id"])
    .orderBy("levels.position")
    .orderBy("series.name")
    .select((eb) => [
      "levels.slug as level",
      "series.slug as series",
      "series.name as name",
      eb.fn.max<Date>("published.updated_at").as("lastmod"),
    ])
    .execute()
  return rows.map(({ level, series, name, lastmod }) => [level, series, name, lastmod])
}

/** Le socle des pages publiques du catalogue : portée, ordre, cartes par matière, séries visibles. */
export const PublicCourses = { MATERIAL_ORDER, PER_GROUP, scope, ofSeries, any, groupsByMaterial, seriesPairs }
