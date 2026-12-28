import { ONLINE_PAGES } from "#contracts/communication/pages.ts"
import { canonicalUrl } from "#server/api/catalog/public.ts"
import { config } from "#server/config.ts"
import { hostname, publicHost } from "#server/http/client.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { alsoAtRailsPath } from "#server/http/protection.ts"
import { PublicSitemapQuery } from "#server/infrastructure/catalog/queries/public-sitemap-query.ts"
import { SitemapQuery } from "#server/infrastructure/communication/queries/sitemap-query.ts"
import { sitemapXml } from "./sitemap.ts"

const robotsTxt = (rules: string): string =>
  `# See https://www.robotstxt.org/robotstxt.html for documentation on how to use the robots.txt file\nUser-agent: *\n${rules}\n`

export default (router: Router): void => {
  router.get("/api/sitemap.xml", open(), alsoAtRailsPath(), async (c) => {
    const [articles, catalog] = [await new SitemapQuery().call(), await new PublicSitemapQuery().call()]
    const headers = { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "max-age=3600, public" }
    return c.body(sitemapXml({ online: ONLINE_PAGES, articles, catalog }), 200, headers)
  })

  // L'hôte de la requête décide, jamais une variable : hors production, tout robot est refusé, sans plan du site (ADR-0074).
  router.get("/api/robots.txt", open(), alsoAtRailsPath(), (c) => {
    const isIndexed = config().indexedHosts.includes(hostname(publicHost(c)))
    const body = robotsTxt(isIndexed ? `Disallow:\n\nSitemap: ${canonicalUrl("/sitemap.xml")}` : "Disallow: /")
    return c.body(body, 200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "max-age=86400, public" })
  })
}
