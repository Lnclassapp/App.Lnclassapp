import { publicSeriesPath, type SeriesPageModel } from "#contracts/catalog/series-pages.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { PublicSeriesQuery } from "#server/infrastructure/catalog/queries/public-series-query.ts"
import { canonicalUrl, toGroup, toNamed } from "./public.ts"

export default (router: Router): void => {
  router.get("/api/niveaux/:level_slug/:series_slug", open(), async (c) => {
    const result = await new PublicSeriesQuery().call({ levelSlug: c.req.param("level_slug"), seriesSlug: c.req.param("series_slug") })
    if (!result) return notFound(c)
    const { level, series, siblings, groups, totalCount, common } = result
    return c.json<SeriesPageModel>({
      canonical: canonicalUrl(publicSeriesPath(level.slug, series.slug)),
      level,
      series,
      siblings: siblings.map(toNamed),
      groups: groups.map(toGroup),
      totalCount,
      common,
    })
  })
}
