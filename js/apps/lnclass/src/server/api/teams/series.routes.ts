import { SeriesInput } from "@lnclass/domain/catalog/dtos/series-input"
import { CreateSeries } from "@lnclass/domain/catalog/use-cases/create-series"
import { DeleteSeries } from "@lnclass/domain/catalog/use-cases/delete-series"
import { UpdateSeries } from "@lnclass/domain/catalog/use-cases/update-series"
import { type EditSeriesModel, type NewSeriesModel, SeriesBody, type SeriesMatrixModel, type SeriesModel } from "#contracts/teams/series.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { type SeriesMatrix, SeriesQuery } from "#server/infrastructure/catalog/queries/series-query.ts"
import { done, refused, taxonomyDependencies } from "./taxonomy.ts"

const matrixModel = (matrix: SeriesMatrix): SeriesMatrixModel => ({
  series: matrix.series.map(({ slug, name }) => ({ slug, name })),
  levels: matrix.levels.map((level) => ({
    slug: level.slug,
    name: level.name,
    cells: matrix.series.map((series) => matrix.cell(level, series)),
  })),
})

export default (router: Router): void => {
  router.get("/api/teams/series", team(), async (c) => {
    const query = new SeriesQuery()
    return c.json<SeriesModel>({ series: await query.call(), matrix: matrixModel(await query.matrix()) })
  })

  router.get("/api/teams/series/new", team(), (c) => c.json<NewSeriesModel>({ values: { name: "" } }))

  router.post("/api/teams/series", team(), async (c) => {
    const dto = new SeriesInput(await readJson(c, SeriesBody))
    const result = await new CreateSeries(taxonomyDependencies()).call({ actor: c.var.actor, dto })
    return sendResult(c, result, ({ name }) => done(c, t("teams.series.create.created", { name })), { input: dto })
  })

  router.get("/api/teams/series/:slug/edit", team(), async (c) => {
    const series = await new SeriesQuery().find({ slug: c.req.param("slug") })
    if (series === null) return notFound(c)
    const { slug, name } = series
    return c.json<EditSeriesModel>({ slug, name, values: { name } })
  })

  router.on(["PATCH", "PUT"], "/api/teams/series/:slug", team(), async (c) => {
    const dto = new SeriesInput(await readJson(c, SeriesBody))
    const result = await new UpdateSeries(taxonomyDependencies()).call({ actor: c.var.actor, slug: c.req.param("slug"), dto })
    return sendResult(c, result, ({ name }) => done(c, t("teams.series.update.updated", { name })), { input: dto })
  })

  /** Une série liée ou utilisée est gardée. */
  router.delete("/api/teams/series/:slug", team(), async (c) => {
    const slug = c.req.param("slug")
    const series = await new SeriesQuery().find({ slug })
    const result = await new DeleteSeries(taxonomyDependencies()).call({ actor: c.var.actor, slug })
    if (!result.ok && result.code === "conflict") return refused(c, t("teams.series.destroy.referenced", { name: series?.name ?? null }))
    return sendResult(c, result, ({ name }) => done(c, t("teams.series.destroy.deleted", { name })))
  })
}
