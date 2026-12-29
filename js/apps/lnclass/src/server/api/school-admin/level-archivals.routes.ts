import { ArchiveLevelClassrooms } from "@lnclass/domain/classroom/use-cases/archive-level-classrooms"
import { LevelArchivalBody } from "#contracts/school-admin/level-archivals.ts"
import { t } from "#i18n/server.ts"
import { refuseInPlace, structureDependencies } from "#server/api/teams/structure.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { flashOf, forbidden, notFound } from "#server/http/responses.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { ownSchool, readOwnSchool } from "./base.ts"

/** « Archiver le niveau » : ses classes actives de l'année, en une fois. */
export default (router: Router): void => {
  router.post("/api/school-admin/school/level-archivals", roles("school_admin"), ownSchool, async (c) => {
    const { level: slug } = await readJson(c, LevelArchivalBody)
    const level = typeof slug === "string" ? (await new TaxonomyRepository().lookup()).level(slug) : null
    if (!level) return notFound(c)

    const { publicId: schoolPublicId } = await readOwnSchool(c.var.schoolId)
    const useCase = new ArchiveLevelClassrooms(structureDependencies())
    const result = await useCase.call({ actor: c.var.actor, schoolPublicId, levelId: level.id })
    if (result.ok)
      return c.json({
        flash: flashOf({ notice: t("school_admin.level_archivals.create.done", { count: result.value, name: level.name }) }),
      })
    if (result.code === "forbidden") return forbidden(c)
    if (result.code === "not_found") return notFound(c)
    return refuseInPlace(c, result, "school_admin.level_archivals.errors", "info")
  })
}
