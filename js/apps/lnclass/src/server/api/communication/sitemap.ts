import { PUBLIC_LEVELS_PATH, publicLevelPath } from "#contracts/catalog/level-pages.ts"
import { publicMaterialPath } from "#contracts/catalog/material-pages.ts"
import { publicSeriesPath } from "#contracts/catalog/series-pages.ts"
import { PUBLIC_PAGE_PATHS, type PublicPageName } from "#contracts/communication/pages.ts"
import { canonicalUrl } from "#server/api/catalog/public.ts"
import type { PublicSitemapResult } from "#server/infrastructure/catalog/queries/public-sitemap-query.ts"
import type { SitemapQueryRow } from "#server/infrastructure/communication/queries/sitemap-query.ts"

type Entry = readonly [path: string, lastmod?: Date]
type Content = { online: readonly PublicPageName[]; articles: readonly SitemapQueryRow[]; catalog: PublicSitemapResult }

const escapeXml = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
const toUrl = ([path, lastmod]: Entry): string => {
  const date = lastmod ? `    <lastmod>${lastmod.toISOString().replace(/\.\d+Z$/, "Z")}</lastmod>\n` : ""
  return `  <url>\n    <loc>${escapeXml(canonicalUrl(path))}</loc>\n${date}  </url>\n`
}

/** Le catalogue : /niveaux, puis les niveaux, les couples niveau × série et les matières qui ont un cours publié (ADR-0099 §4.4). */
function catalogEntries({ levels, series, materials }: PublicSitemapResult): Entry[] {
  if (levels.length === 0) return []
  const latest = new Date(Math.max(...levels.map(([, lastmod]) => lastmod.getTime())))
  return [
    [PUBLIC_LEVELS_PATH, latest],
    ...levels.map(([slug, lastmod]): Entry => [publicLevelPath(slug), lastmod]),
    ...series.map(([level, slug, lastmod]): Entry => [publicSeriesPath(level, slug), lastmod]),
    ...materials.map(([slug, lastmod]): Entry => [publicMaterialPath(slug), lastmod]),
  ]
}

/** Le plan du site, mêmes octets que le builder de Rails. */
export function sitemapXml({ online, articles, catalog }: Content): string {
  const entries: Entry[] = [
    ["/"],
    ["/aide"],
    ...online.map((page): Entry => [PUBLIC_PAGE_PATHS[page]]),
    ["/blog"],
    ...articles.map(({ slug, updatedAt }): Entry => [`/blog/${encodeURIComponent(slug)}`, updatedAt]),
    ...catalogEntries(catalog),
  ]
  const urls = entries.map(toUrl).join("")
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`
}
