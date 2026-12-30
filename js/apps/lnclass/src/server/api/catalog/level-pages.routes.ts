import { type LevelPageModel, type LevelPagesModel, PUBLIC_LEVELS_PATH, publicLevelPath } from "#contracts/catalog/level-pages.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { PublicLevelsQuery } from "#server/infrastructure/catalog/queries/public-levels-query.ts"
import { canonicalUrl, toGroup, toNamed } from "./public.ts"

export default (router: Router): void => {
  router.get("/api/niveaux", open(), async (c) => {
    const levels = await new PublicLevelsQuery().levels()
    return c.json<LevelPagesModel>({
      canonical: canonicalUrl(PUBLIC_LEVELS_PATH),
      levels: levels.map(({ slug, name, cycle, count, series }) => ({
        slug,
        name,
        cycle,
        count,
        series: series.map(([, label]) => label),
      })),
    })
  })

  router.get("/api/niveaux/:slug", open(), async (c) => {
    const space = await new PublicLevelsQuery().space({ slug: c.req.param("slug") })
    if (!space) return notFound(c)
    const { slug, name, series, groups, totalCount } = space
    const canonical = canonicalUrl(publicLevelPath(slug))
    return c.json<LevelPageModel>({ canonical, slug, name, series: series.map(toNamed), groups: groups.map(toGroup), totalCount })
  })
}
