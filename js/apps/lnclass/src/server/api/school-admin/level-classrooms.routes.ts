import type { Classroom } from "@lnclass/domain/classroom/entities/classroom"
import { AddLevelClassroom } from "@lnclass/domain/classroom/use-cases/add-level-classroom"
import { RemoveLevelClassroom } from "@lnclass/domain/classroom/use-cases/remove-level-classroom"
import type { Result } from "@lnclass/domain/shared/result"
import { LevelClassroomBody } from "#contracts/teams/level-classrooms.ts"
import { t } from "#i18n/server.ts"
import { refuseInPlace, structureDependencies } from "#server/api/teams/structure.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { flashOf } from "#server/http/responses.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { ownSchool, readOwnSchool } from "./base.ts"

/** Les messages sont ceux de l'équipe ; un refus se dit sur place, le bloc se relit. */
const respond = (c: AppContext, result: Result<Classroom>, action: "create" | "destroy"): Response =>
  result.ok
    ? c.json({ flash: flashOf({ notice: t(`teams.level_classrooms.${action}.done`, { name: result.value.name }) }) })
    : refuseInPlace(c, result, "teams.level_classrooms.errors", "alert")

/** « + » et « − » du bloc « Classes par niveau » de « Établissement ». */
export default (router: Router): void => {
  router.post("/api/school-admin/school/level-classrooms", roles("school_admin"), ownSchool, async (c) => {
    const { level = null, series = null } = await readJson(c, LevelClassroomBody)
    const { publicId: schoolPublicId } = await readOwnSchool(c.var.schoolId)
    const useCase = new AddLevelClassroom({ ...structureDependencies(), taxonomy: new TaxonomyRepository() })
    return respond(c, await useCase.call({ actor: c.var.actor, schoolPublicId, levelSlug: level, seriesSlug: series }), "create")
  })

  router.delete("/api/school-admin/school/level-classrooms/:public_id", roles("school_admin"), ownSchool, async (c) => {
    const { publicId: schoolPublicId } = await readOwnSchool(c.var.schoolId)
    const input = { actor: c.var.actor, schoolPublicId, classroomPublicId: c.req.param("public_id") }
    return respond(c, await new RemoveLevelClassroom(structureDependencies()).call(input), "destroy")
  })
}
