import { db } from "@lnclass/db"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { type ArticleDetailImage, COVER_COLUMNS, coverImage } from "./article-detail-query.ts"

export type PublishedArticlesQueryRow = {
  slug: string
  title: string
  excerpt: string | null
  publishedOn: CalendarDate
  cover: ArticleDetailImage | null
}
export type PublishedArticlesPage = { rows: PublishedArticlesQueryRow[]; page: number; pages: number }

const PER_PAGE = 10
const published = () => db().selectFrom("articles").where("articles.status", "=", "published")

/** Liste publique du blog, publiés seulement, du plus récent au plus ancien. */
export class PublishedArticlesQuery {
  static readonly PER_PAGE = PER_PAGE

  /** page : entier ≥ 1, lu par la route. Au-delà de la dernière, aucune ligne (la route répond 404). Deux requêtes. */
  async call({ page }: { page: number }): Promise<PublishedArticlesPage> {
    const { count } = await published()
      .select((eb) => eb.fn.countAll<number>().as("count"))
      .executeTakeFirstOrThrow()
    const rows = await published()
      .leftJoin("article_images as covers", "covers.id", "articles.cover_image_id")
      .select((eb) => ["articles.slug", "articles.title", "articles.excerpt", eb.ref("articles.published_at").$notNull().as("publishedAt")])
      .select(COVER_COLUMNS)
      .orderBy("articles.published_at", "desc")
      .orderBy("articles.id", "desc")
      .offset((page - 1) * PER_PAGE)
      .limit(PER_PAGE)
      .execute()
    return {
      rows: rows.map((row) => ({
        slug: row.slug,
        title: row.title,
        excerpt: row.excerpt,
        publishedOn: toCalendarDate(row.publishedAt),
        cover: coverImage(row),
      })),
      page,
      pages: Math.max(Math.ceil(count / PER_PAGE), 1),
    }
  }

  /** Lue par le lien du blog à chaque rendu du pied de page (BL-06). */
  async isAny(): Promise<boolean> {
    return (await published().select("articles.id").limit(1).executeTakeFirst()) !== undefined
  }
}
