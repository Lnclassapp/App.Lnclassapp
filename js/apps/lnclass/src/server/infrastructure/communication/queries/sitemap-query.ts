import { db } from "@lnclass/db"

export type SitemapQueryRow = { slug: string; updatedAt: Date }

/** Articles publiés du plan du site (updatedAt pour lastmod), la publication la plus récente d'abord. */
export class SitemapQuery {
  async call(): Promise<SitemapQueryRow[]> {
    return db()
      .selectFrom("articles")
      .where("status", "=", "published")
      .orderBy("published_at", "desc")
      .orderBy("id", "desc")
      .select(["slug", "updated_at as updatedAt"])
      .execute()
  }
}
