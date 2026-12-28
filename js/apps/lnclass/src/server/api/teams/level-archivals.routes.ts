import { ArchiveLevelClassrooms } from "@lnclass/domain/classroom/use-cases/archive-level-classrooms"
import { failure } from "@lnclass/domain/shared/result"
import { LevelArchivalBody } from "#contracts/teams/level-archivals.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, notFound } from "#server/http/responses.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { refuseInPlace, structureDependencies } from "./structure.ts"

/** « Archiver le niveau » : toutes ses classes actives en une fois. */
export default (router: Router): void => {
  router.post("/api/teams/schools/:school_public_id/level-archivals", team(), async (c) => {
    const schoolPublicId = c.req.param("school_public_id")
    const { level: slug } = await readJson(c, LevelArchivalBody)
    const level = (await new TaxonomyRepository().lookup()).level(slug)
    const useCase = new ArchiveLevelClassrooms(structureDependencies())
    const result = level ? await useCase.call({ actor: c.var.actor, schoolPublicId, levelId: level.id }) : failure("not_found")
    if ((await new SchoolRepository().findByPublicId({ publicId: schoolPublicId })) === null) return notFound(c)
    if (!result.ok) return refuseInPlace(c, result, "teams.level_archivals.errors", "info")
    return c.json({ flash: flashOf({ notice: t("teams.level_archivals.create.done", { count: result.value }) }) })
  })
}
