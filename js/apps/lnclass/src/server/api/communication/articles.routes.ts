import { ReadArticlePolicy } from "@lnclass/domain/communication/policies/read-article-policy"
import { RecordArticleRead } from "@lnclass/domain/communication/use-cases/record-article-read"
import pg from "pg"
import type { ArticleGoneModel, ArticleModel, ArticleStatus, ArticlesModel } from "#contracts/communication/articles.ts"
import { canonicalUrl } from "#server/api/catalog/public.ts"
import { queryParam } from "#server/http/body.ts"
import { userAgent } from "#server/http/client.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { isOutage } from "#server/infrastructure/assessment/repositories/essential-read-repository.ts"
import { ArticleDetailQuery } from "#server/infrastructure/communication/queries/article-detail-query.ts"
import { PublishedArticlesQuery } from "#server/infrastructure/communication/queries/published-articles-query.ts"
import { ArticleRepository } from "#server/infrastructure/communication/repositories/article-repository.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { renderedArticleBody } from "./article-body.ts"

/** Un entier de 1 à 999 999 ; absent ou invalide, la première page. */
const PAGE = /^[1-9]\d{0,5}$/

export default (router: Router): void => {
  router.get("/api/blog", open(), async (c) => {
    const asked = queryParam(c, "page") ?? ""
    const { rows, page, pages } = await new PublishedArticlesQuery().call({ page: PAGE.test(asked) ? Number(asked) : 1 })
    // Pas de page vide indexable (UDR-0066 §3.1).
    if (page > pages) return notFound(c)
    const canonical = canonicalUrl(page > 1 ? `/blog?page=${page}` : "/blog")
    return c.json({ rows, page, pages, canonical } satisfies ArticlesModel)
  })

  // Un « expired » rendu par sendResult mènerait à la connexion : l'article archivé répond ici, en 410 (ADR-0074 §4.2).
  router.get("/api/blog/:slug", open(), async (c) => {
    const found = await new ArticleDetailQuery().call({ slug: c.req.param("slug") })
    if (found === null) return notFound(c)
    const article = { ...found, status: found.status as ArticleStatus }
    const read = new ReadArticlePolicy().call({ actor: c.var.actor, article })
    if (!read.ok) return read.code === "expired" ? c.json({ failed: true } satisfies ArticleGoneModel, 410) : notFound(c)

    if (c.req.method === "GET" && !c.env?.page?.head) await recordRead(c, article)
    const { slug, title, excerpt, status, publishedOn, authorName, cover, body } = article
    const canonical = canonicalUrl(`/blog/${slug}`)
    return c.json({
      slug,
      title,
      excerpt,
      status,
      publishedOn,
      authorName,
      cover,
      body: await renderedArticleBody(body),
      canonical,
    } satisfies ArticleModel)
  })
}

/** Une panne de la base ne bloque jamais la page (ADR-0074 §4.7) ; toute autre erreur est un bogue, et remonte. */
async function recordRead(c: AppContext, article: { id: number; status: ArticleStatus }): Promise<void> {
  await new RecordArticleRead({
    articles: new ArticleRepository(),
    policy: new ReadArticlePolicy(),
    reporter: errorReporter,
    recoverable: (error) => error instanceof pg.DatabaseError || isOutage(error),
  }).call({ actor: c.var.actor, article, userAgent: userAgent(c), headers: c.req.raw.headers })
}
