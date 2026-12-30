import type { Classroom } from "@lnclass/domain/classroom/entities/classroom"
import { AddLevelClassroom } from "@lnclass/domain/classroom/use-cases/add-level-classroom"
import { RemoveLevelClassroom } from "@lnclass/domain/classroom/use-cases/remove-level-classroom"
import type { Result } from "@lnclass/domain/shared/result"
import { LevelClassroomBody } from "#contracts/teams/level-classrooms.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, notFound } from "#server/http/responses.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { refuseInPlace, structureDependencies } from "./structure.ts"

const isKnown = async (publicId: string): Promise<boolean> => (await new SchoolRepository().findByPublicId({ publicId })) !== null

const respond = (c: AppContext, result: Result<Classroom>, action: "create" | "destroy"): Response =>
  result.ok
    ? c.json({ flash: flashOf({ notice: t(`teams.level_classrooms.${action}.done`, { name: result.value.name }) }) })
    : refuseInPlace(c, result, "teams.level_classrooms.errors", "alert")

/** « + » et « − » du bloc « Classes par niveau ». */
export default (router: Router): void => {
  router.post("/api/teams/schools/:school_public_id/level-classrooms", team(), async (c) => {
    const schoolPublicId = c.req.param("school_public_id")
    if (!(await isKnown(schoolPublicId))) return notFound(c)
    const { level = null, series = null } = await readJson(c, LevelClassroomBody)
    const useCase = new AddLevelClassroom({ ...structureDependencies(), taxonomy: new TaxonomyRepository() })
    return respond(c, await useCase.call({ actor: c.var.actor, schoolPublicId, levelSlug: level, seriesSlug: series }), "create")
  })

  router.delete("/api/teams/schools/:school_public_id/level-classrooms/:public_id", team(), async (c) => {
    const schoolPublicId = c.req.param("school_public_id")
    if (!(await isKnown(schoolPublicId))) return notFound(c)
    const input = { actor: c.var.actor, schoolPublicId, classroomPublicId: c.req.param("public_id") }
    return respond(c, await new RemoveLevelClassroom(structureDependencies()).call(input), "destroy")
  })
}
