import { db } from "@lnclass/db"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { actionTextHtml } from "#server/infrastructure/shared/rich-text-sanitizer.ts"
import { ArticleSignature } from "./article-signature.ts"

/** Une image servie par Lnclass (/blog/images/:publicId) : dimensions en pixels, alt lu sur la page de l'article. */
export type ArticleDetailImage = { publicId: string; alt: string | null; width: number; height: number }
/**
 * authorName : null pour « L'équipe Lnclass » (ArticleSignature). body : le HTML canonique d'Action Text, dont les pièces jointes
 * restent à rendre. id : pour le compteur de lectures (RecordArticleRead).
 */
export type ArticleDetailQueryRow = {
  id: number
  slug: string
  title: string
  excerpt: string | null
  status: string
  publishedOn: CalendarDate | null
  authorName: string | null
  cover: ArticleDetailImage | null
  body: string | null
}
export type CoverColumns = {
  coverPublicId: string | null
  coverAlt: string | null
  coverWidth: number | null
  coverHeight: number | null
}

/** Les colonnes de la couverture, lues aussi par PublishedArticlesQuery après la jointure « covers ». */
export const COVER_COLUMNS = [
  "covers.public_id as coverPublicId",
  "articles.cover_alt as coverAlt",
  "covers.width as coverWidth",
  "covers.height as coverHeight",
] as const

export const coverImage = ({ coverPublicId, coverAlt, coverWidth, coverHeight }: CoverColumns): ArticleDetailImage | null =>
  coverPublicId === null || coverWidth === null || coverHeight === null
    ? null
    : { publicId: coverPublicId, alt: coverAlt, width: coverWidth, height: coverHeight }

/** Un article du blog par son slug, tous états, en une requête : lire un brouillon ou un archivé est l'affaire de ReadArticlePolicy. */
export class ArticleDetailQuery {
  async call({ slug }: { slug: string }): Promise<ArticleDetailQueryRow | null> {
    const row = await db()
      .selectFrom("articles")
      .innerJoin("users", "users.id", "articles.author_id")
      .leftJoin("article_images as covers", "covers.id", "articles.cover_image_id")
      .leftJoin("action_text_rich_texts", (join) =>
        join
          .onRef("action_text_rich_texts.record_id", "=", "articles.id")
          .on("action_text_rich_texts.record_type", "=", "Orm::Article")
          .on("action_text_rich_texts.name", "=", "body"),
      )
      .where("articles.slug", "=", slug)
      .select(["articles.id", "articles.slug", "articles.title", "articles.excerpt", "articles.status", "articles.published_at"])
      .select(ArticleSignature.AUTHOR_NAME.as("authorName"))
      .select(COVER_COLUMNS)
      .select("action_text_rich_texts.body")
      .executeTakeFirst()
    if (!row) return null

    const { id, title, excerpt, status, published_at, authorName, body } = row
    const publishedOn = published_at && toCalendarDate(published_at)
    return {
      id,
      slug: row.slug,
      title,
      excerpt,
      status,
      publishedOn,
      authorName,
      cover: coverImage(row),
      body: body === null ? null : actionTextHtml(body),
    }
  }
}
