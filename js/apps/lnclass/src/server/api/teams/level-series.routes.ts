import { LinkLevelSeries } from "@lnclass/domain/catalog/use-cases/link-level-series"
import { UnlinkLevelSeries } from "@lnclass/domain/catalog/use-cases/unlink-level-series"
import type { Result } from "@lnclass/domain/shared/result"
import { LevelSeriesBody } from "#contracts/teams/level-series.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { SeriesQuery } from "#server/infrastructure/catalog/queries/series-query.ts"
import { ClassroomPlanRepository } from "#server/infrastructure/classroom/repositories/classroom-plan-repository.ts"
import { done, refused, taxonomyDependencies } from "./taxonomy.ts"

type Pair = { levelSlug: string; seriesSlug: string }
/** Refus rendus en place (422), avec la clé de leur raison : couple déjà lié ou utilisé, niveau du premier cycle. */
const REFUSALS: Partial<Record<string, "refused" | "first_cycle">> = { conflict: "refused", invalid: "first_cycle" }

async function sendCell<T>(c: AppContext, action: "create" | "destroy", pair: Pair, result: Result<T>): Promise<Response> {
  const refusal = result.ok ? undefined : REFUSALS[result.code]
  if (!result.ok && refusal === undefined) return sendResult(c, result, () => notFound(c))
  const cell = await new SeriesQuery().cell(pair)
  if (cell === null) return notFound(c)
  const message = t(`teams.level_series.${action}.${refusal ?? "done"}`, { level: cell.levelName, series: cell.seriesName })
  return refusal === undefined ? done(c, message) : refused(c, message)
}

/** Plusieurs séries envoyées : Rails en relie une seule, parmi celles qui existent. Ici la première par nom, celle que dit son message. */
async function sentSeries(slugs: string[]): Promise<string> {
  if (slugs.length < 2) return slugs[0] ?? ""
  return (await new SeriesQuery().call()).find(({ slug }) => slugs.includes(slug))?.slug ?? ""
}

export default (router: Router): void => {
  router.post("/api/teams/levels/:level_slug/series", team(), async (c) => {
    const seriesSlug = await sentSeries((await readJson(c, LevelSeriesBody)).series_slug)
    const pair = { levelSlug: c.req.param("level_slug"), seriesSlug }
    const useCase = new LinkLevelSeries({ ...taxonomyDependencies(), classroomPlan: new ClassroomPlanRepository() })
    return sendCell(c, "create", pair, await useCase.call({ actor: c.var.actor, ...pair }))
  })

  router.delete("/api/teams/levels/:level_slug/series/:series_slug", team(), async (c) => {
    const pair = { levelSlug: c.req.param("level_slug"), seriesSlug: c.req.param("series_slug") }
    return sendCell(c, "destroy", pair, await new UnlinkLevelSeries(taxonomyDependencies()).call({ actor: c.var.actor, ...pair }))
  })
}
