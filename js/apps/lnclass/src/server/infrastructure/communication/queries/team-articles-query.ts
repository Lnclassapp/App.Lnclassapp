import { db, sql } from "@lnclass/db"
import { clampPage, type PageParam } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"

export type TeamArticlesQueryRow = {
  publicId: string
  slug: string
  title: string
  status: string
  signature: string
  authorName: string
  publishedAt: Date | null
  archivedAt: Date | null
  updatedAt: Date
  readsCount: number
}
export type TeamArticlesPage = { rows: TeamArticlesQueryRow[]; totalCount: number; page: number; pages: number }

const PER_PAGE = 20
const articles = () => db().selectFrom("articles").innerJoin("users", "users.id", "articles.author_id")
/** UDR-0067 §3.2 : l'équipe lit le nom réel de l'auteur, quelle que soit la signature. */
const rows = () =>
  articles().select([
    "articles.public_id as publicId",
    "articles.slug",
    "articles.title",
    "articles.status",
    "articles.signature",
    sql<string>`users.first_name || ' ' || users.last_name`.as("authorName"),
    "articles.published_at as publishedAt",
    "articles.archived_at as archivedAt",
    "articles.updated_at as updatedAt",
    "articles.reads_count as readsCount",
  ])

/** Liste de gestion du blog : tous les articles, du plus récemment modifié. */
export class TeamArticlesQuery {
  static readonly PER_PAGE = PER_PAGE

  async call({ page: asked = 1 }: { page?: PageParam } = {}): Promise<TeamArticlesPage> {
    const { totalCount } = await articles()
      .select((eb) => eb.fn.countAll<number>().as("totalCount"))
      .executeTakeFirstOrThrow()
    const { page, pages } = clampPage(asked, totalCount, PER_PAGE)
    const found = await rows()
      .orderBy("articles.updated_at", "desc")
      .orderBy("articles.id", "desc")
      .offset((page - 1) * PER_PAGE)
      .limit(PER_PAGE)
      .execute()
    return { rows: found, totalCount, page, pages }
  }

  /** Une ligne relue après une transition ou une publication refusée. */
  async find({ publicId }: { publicId: string }): Promise<TeamArticlesQueryRow | null> {
    return (await rows().where("articles.public_id", "=", publicId).executeTakeFirst()) ?? null
  }
}
