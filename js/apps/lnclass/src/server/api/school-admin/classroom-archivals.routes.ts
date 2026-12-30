import type { Classroom } from "@lnclass/domain/classroom/entities/classroom"
import { ArchiveClassroom } from "@lnclass/domain/classroom/use-cases/archive-classroom"
import { RestoreClassroom } from "@lnclass/domain/classroom/use-cases/restore-classroom"
import type { Result } from "@lnclass/domain/shared/result"
import { t } from "#i18n/server.ts"
import { refuseInPlace, structureDependencies } from "#server/api/teams/structure.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { flashOf, forbidden, notFound } from "#server/http/responses.ts"
import { ownSchool, readOwnSchool } from "./base.ts"

const PATH = "/school-admin/school/classroom-archivals/:public_id"

/** Un conflit (déjà archivée, pas archivée) : message neutre, la page se relit. L'archivage offre « Annuler ». */
function respond(c: AppContext, result: Result<Classroom>, action: "archive" | "restore"): Response {
  if (!result.ok) {
    if (result.code === "forbidden") return forbidden(c)
    if (result.code === "not_found") return notFound(c)
    return refuseInPlace(c, result, "school_admin.classroom_archivals.errors", "info")
  }
  const { name, publicId } = result.value
  const flash = flashOf({ notice: t(`school_admin.classroom_archivals.${action}.done`, { name }) })
  if (action === "restore") return c.json({ flash })
  const undo = {
    label: t("school_admin.classroom_archivals.archive.undo"),
    href: PATH.replace(":public_id", publicId).concat("/restore"),
    method: "patch",
  }
  return c.json({ flash: { ...flash, action: undo } })
}

/** « Archiver la classe » et « Restaurer la classe » du menu ⋮ d'une carte. */
export default (router: Router): void => {
  router.patch(`/api${PATH}/archive`, roles("school_admin"), ownSchool, async (c) => {
    const { publicId: schoolPublicId } = await readOwnSchool(c.var.schoolId)
    const input = { actor: c.var.actor, schoolPublicId, classroomPublicId: c.req.param("public_id") }
    return respond(c, await new ArchiveClassroom(structureDependencies()).call(input), "archive")
  })

  router.patch(`/api${PATH}/restore`, roles("school_admin"), ownSchool, async (c) => {
    const { publicId: schoolPublicId } = await readOwnSchool(c.var.schoolId)
    const input = { actor: c.var.actor, schoolPublicId, classroomPublicId: c.req.param("public_id") }
    return respond(c, await new RestoreClassroom(structureDependencies()).call(input), "restore")
  })
}
