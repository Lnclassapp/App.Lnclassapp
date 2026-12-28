import { LevelInput } from "@lnclass/domain/catalog/dtos/level-input"
import { Level } from "@lnclass/domain/catalog/entities/level"
import { CreateLevel } from "@lnclass/domain/catalog/use-cases/create-level"
import { DeleteLevel } from "@lnclass/domain/catalog/use-cases/delete-level"
import { UpdateLevel } from "@lnclass/domain/catalog/use-cases/update-level"
import { type EditLevelModel, LevelBody, type LevelsModel, type NewLevelModel } from "#contracts/teams/levels.ts"
import { toSentence } from "#i18n/format.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { LevelsQuery, type LevelsRow } from "#server/infrastructure/catalog/queries/levels-query.ts"
import { ClassroomPlanRepository } from "#server/infrastructure/classroom/repositories/classroom-plan-repository.ts"
import { done, refused, taxonomyDependencies } from "./taxonomy.ts"

/** « 1 série, 2 classes et 1 cours » : seul ce qui retient le niveau est nommé. */
function usageOf(level: LevelsRow): string {
  const usage = { series: level.seriesNames.length, classrooms: level.classroomsCount, courses: level.coursesCount }
  return toSentence(
    Object.entries(usage)
      .filter(([, count]) => count > 0)
      .map(([name, count]) => t(`teams.levels.destroy.usage.${name}`, { count })),
  )
}

export default (router: Router): void => {
  router.get("/api/teams/levels", team(), async (c) => c.json<LevelsModel>({ levels: await new LevelsQuery().call() }))

  // Position suivante proposée, et premier cycle coché par défaut.
  router.get("/api/teams/levels/new", team(), async (c) => {
    const position = Math.max(0, ...(await new LevelsQuery().call()).map((level) => level.position)) + 1
    return c.json<NewLevelModel>({ values: { name: null, position: String(position), cycle: Level.CYCLES[0] } })
  })

  router.post("/api/teams/levels", team(), async (c) => {
    const dto = new LevelInput(await readJson(c, LevelBody))
    const useCase = new CreateLevel({ ...taxonomyDependencies(), classroomPlan: new ClassroomPlanRepository() })
    const result = await useCase.call({ actor: c.var.actor, dto })
    return sendResult(c, result, ({ name }) => done(c, t("teams.levels.create.created", { name })), { input: dto })
  })

  router.get("/api/teams/levels/:slug/edit", team(), async (c) => {
    const level = await new LevelsQuery().find({ slug: c.req.param("slug") })
    if (level === null) return notFound(c)
    const { slug, name, position, cycle } = level
    return c.json<EditLevelModel>({ slug, values: { name, position: String(position), cycle } })
  })

  router.on(["PATCH", "PUT"], "/api/teams/levels/:slug", team(), async (c) => {
    const dto = new LevelInput(await readJson(c, LevelBody))
    const result = await new UpdateLevel(taxonomyDependencies()).call({ actor: c.var.actor, slug: c.req.param("slug"), dto })
    return sendResult(c, result, ({ name }) => done(c, t("teams.levels.update.updated", { name })), { input: dto })
  })

  router.delete("/api/teams/levels/:slug", team(), async (c) => {
    const slug = c.req.param("slug")
    const result = await new DeleteLevel(taxonomyDependencies()).call({ actor: c.var.actor, slug })
    if (!result.ok && result.code === "conflict") {
      const level = await new LevelsQuery().find({ slug })
      if (level === null) return notFound(c)
      const message = t("teams.levels.destroy.referenced", { name: level.name, usage: usageOf(level) })
      return refused(c, message, t("teams.levels.destroy.referenced_title"))
    }
    return sendResult(c, result, () => done(c, t("teams.levels.destroy.deleted")))
  })
}
