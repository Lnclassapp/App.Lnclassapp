import { db } from "@lnclass/db"
import type { Actor } from "@lnclass/domain/identity/entities/actor"

type CourseDetailCourseFields = Omit<CourseDetailCourseRow, "isReadableChainPublished">

/** content : le HTML brut du texte riche (action_text_rich_texts), à assainir au rendu ; null sans contenu. */
export class CourseDetailCourseRow {
  readonly slug: string
  readonly name: string
  readonly subtitle: string | null
  readonly status: string
  readonly levelName: string
  readonly seriesName: string | null
  readonly materialName: string
  readonly materialSlug: string
  readonly materialCategory: string
  readonly content: string | null

  constructor(fields: CourseDetailCourseFields) {
    this.slug = fields.slug
    this.name = fields.name
    this.subtitle = fields.subtitle
    this.status = fields.status
    this.levelName = fields.levelName
    this.seriesName = fields.seriesName
    this.materialName = fields.materialName
    this.materialSlug = fields.materialSlug
    this.materialCategory = fields.materialCategory
    this.content = fields.content
  }

  /** Le fait que juge ReadPublishedPolicy : un cours n'a pas de parent, sa chaîne est publiée s'il l'est. */
  get isReadableChainPublished(): boolean {
    return this.status === "published"
  }
}

export type CourseDetailEssentialRow = { slug: string; name: string; subtitle: string | null; status: string; exercisesCount: number }
export type CourseDetailRow = { course: CourseDetailCourseRow; essentials: CourseDetailEssentialRow[] }

/** La page d'un cours (CA-04) : badges, statut, contenu riche, fiches publiées (toutes pour l'équipe). */
export class CourseDetailQuery {
  /** null : slug inconnu. La lecture d'un brouillon est l'affaire de ReadPublishedPolicy, en aval. */
  async call({ slug, actor }: { slug: string; actor: Actor }): Promise<CourseDetailRow | null> {
    const record = await db()
      .selectFrom("courses")
      .innerJoin("levels", "levels.id", "courses.level_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .leftJoin("series", "series.id", "courses.series_id")
      .leftJoin("action_text_rich_texts as texts", (join) =>
        join.onRef("texts.record_id", "=", "courses.id").on("texts.record_type", "=", "Orm::Course").on("texts.name", "=", "content"),
      )
      .where("courses.slug", "=", slug)
      .select([
        "courses.id",
        "courses.slug",
        "courses.name",
        "courses.subtitle",
        "courses.status",
        "levels.name as levelName",
        "series.name as seriesName",
        "materials.name as materialName",
        "materials.slug as materialSlug",
        "materials.category as materialCategory",
        "texts.body as content",
      ])
      .executeTakeFirst()
    if (!record) return null
    const { id, ...course } = record
    return { course: new CourseDetailCourseRow(course), essentials: await this.essentials(id, actor.isTeam) }
  }

  /** all : brouillons et archivés compris, fiches comme exercices (équipe). */
  private async essentials(courseId: number, all: boolean): Promise<CourseDetailEssentialRow[]> {
    let scope = db().selectFrom("essentials").where("course_id", "=", courseId)
    if (!all) scope = scope.where("status", "=", "published")
    const rows = await scope.orderBy("position").select(["id", "slug", "name", "subtitle", "status"]).execute()
    const counts = await this.exercisesCount(
      rows.map((row) => row.id),
      all,
    )
    return rows.map(({ id, ...row }) => ({ ...row, exercisesCount: counts.get(id) ?? 0 }))
  }

  private async exercisesCount(essentialIds: number[], all: boolean): Promise<Map<number | null, number>> {
    if (essentialIds.length === 0) return new Map()
    let scope = db().selectFrom("exercises").where("essential_id", "in", essentialIds)
    if (!all) scope = scope.where("status", "=", "published")
    const rows = await scope
      .select((eb) => ["essential_id", eb.fn.countAll<number>().as("count")])
      .groupBy("essential_id")
      .execute()
    return new Map(rows.map((row) => [row.essential_id, row.count]))
  }
}
