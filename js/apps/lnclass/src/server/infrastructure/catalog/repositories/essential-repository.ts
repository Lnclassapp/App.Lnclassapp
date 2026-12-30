import { db, jsonb } from "@lnclass/db"
import { Essential } from "@lnclass/domain/catalog/entities/essential"
import { NotionPractice } from "@lnclass/domain/catalog/entities/notion-practice"
import { isHash } from "@lnclass/domain/catalog/entities/ruby-text"
import type { RawObject } from "@lnclass/domain/catalog/ports/content-tree-writer-port"
import { type EssentialRepositoryPort, essentialKey, type PracticeNotion } from "@lnclass/domain/catalog/ports/essential-repository-port"
import type { ContentStatus } from "@lnclass/domain/shared/content-status"
import { NaturalKey } from "@lnclass/domain/shared/natural-key"
import { transitionContent } from "./rows.ts"

export class EssentialRepository implements EssentialRepositoryPort {
  async findBySlug({ slug }: { slug: string }): Promise<Essential | null> {
    const row = await db()
      .selectFrom("essentials")
      .innerJoin("courses", "courses.id", "essentials.course_id")
      .selectAll("essentials")
      .select("courses.status as course_status")
      .where("essentials.slug", "=", slug)
      .executeTakeFirst()
    if (!row) return null
    return new Essential({
      id: row.id,
      slug: row.slug,
      courseId: row.course_id,
      name: row.name,
      subtitle: row.subtitle,
      position: row.position,
      authorId: row.author_id,
      status: row.status as ContentStatus,
      publishedAt: row.published_at,
      archivedAt: row.archived_at,
      courseStatus: row.course_status as ContentStatus,
    })
  }

  /** La ligne est verrouillée avant d'être lue : le statut que voit le use case est celui qui sera écrit (menace.md, n° 15). */
  async lock({ id }: { id: number }): Promise<void> {
    await db().selectFrom("essentials").select("id").where("id", "=", id).forUpdate().executeTakeFirstOrThrow()
  }

  /** La notion lue pour être jugée, et son entraînement avec corrigé ; null sans entraînement. */
  async practiceFor(input: { courseSlug: string; notionSlug: string; statuses: readonly ContentStatus[] }): Promise<PracticeNotion | null> {
    if (input.statuses.length === 0) return null
    const row = await db()
      .selectFrom("essentials")
      .innerJoin("courses", "courses.id", "essentials.course_id")
      .select(["essentials.slug", "essentials.name", "essentials.status", "essentials.sheet"])
      .select(["courses.status as course_status", "courses.level_id", "courses.series_id"])
      .where("essentials.slug", "=", input.notionSlug)
      .where("essentials.status", "in", input.statuses)
      .where("courses.slug", "=", input.courseSlug)
      .executeTakeFirst()
    const practice = row && NotionPractice.fromRaw(sheetFrom(row.sheet).practice)
    if (!row || !practice) return null
    return {
      slug: row.slug,
      name: row.name,
      status: row.status as ContentStatus,
      courseStatus: row.course_status as ContentStatus,
      levelId: row.level_id,
      seriesId: row.series_id,
      practice,
      isReadableChainPublished: row.status === "published" && row.course_status === "published",
    }
  }

  async sheetOf({ id }: { id: number }): Promise<RawObject> {
    const row = await db().selectFrom("essentials").select("sheet").where("id", "=", id).executeTakeFirst()
    return sheetFrom(row?.sheet)
  }

  /** Le nom et la fiche fusionnée par le use case ; slug, statut, position et dates de publication restent. */
  async correctText({ id, name, sheet, at }: { id: number; name: string; sheet: RawObject; at: Date }): Promise<void> {
    await db()
      .updateTable("essentials")
      .set({ name, sheet: jsonb(sheet), updated_at: at })
      .where("id", "=", id)
      .execute()
  }

  transition(input: { id: number; to: ContentStatus; at: Date }): Promise<void> {
    return transitionContent("essentials", input)
  }

  async existingKeys({ courseIds = null }: { courseIds?: readonly number[] | null } = {}): Promise<ReadonlySet<string>> {
    if (courseIds?.length === 0) return new Set()
    const rows = await db()
      .selectFrom("essentials")
      .select(["course_id", "name"])
      .$if(courseIds !== null, (query) => query.where("course_id", "in", courseIds ?? []))
      .execute()
    return new Set(rows.map((row) => essentialKey(row.course_id, row.name)))
  }

  async idsByName({ courseId }: { courseId: number }): Promise<ReadonlyMap<string, number>> {
    const rows = await db().selectFrom("essentials").select(["name", "id"]).where("course_id", "=", courseId).execute()
    return new Map(rows.map((row) => [NaturalKey.normalize(row.name), row.id]))
  }

  async names({ courseId }: { courseId: number }): Promise<string[]> {
    const query = db().selectFrom("essentials").select("name").where("course_id", "=", courseId)
    return (await query.orderBy("position").orderBy("id").execute()).map((row) => row.name)
  }

  async nextPosition({ courseId }: { courseId: number }): Promise<number> {
    const row = await db()
      .selectFrom("essentials")
      .select((eb) => eb.fn.max("position").as("last"))
      .where("course_id", "=", courseId)
      .executeTakeFirst()
    return (row?.last ?? 0) + 1
  }

  async draftSlugs({ courseId }: { courseId: number }): Promise<string[]> {
    const query = db().selectFrom("essentials").select("slug").where("course_id", "=", courseId).where("status", "=", "draft")
    return (await query.orderBy("position").orderBy("id").execute()).map((row) => row.slug)
  }

  async takenSlugs(): Promise<Set<string>> {
    return new Set((await db().selectFrom("essentials").select("slug").execute()).map((row) => row.slug))
  }
}

const sheetFrom = (sheet: unknown): RawObject => (isHash(sheet) ? sheet : {})
