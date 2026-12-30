import { t } from "#i18n/server.ts"
import { editClassroomSettings, updateClassroomSettings } from "#server/api/teams/classroom-settings-actions.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { ownSchool, readOwnSchool } from "./base.ts"

const PATH = "/api/school-admin/school/classroom-settings/:public_id"

/** « Modifier la classe » du menu ⋮ d'une carte de la page d'un niveau. */
export default (router: Router): void => {
  router.get(`${PATH}/edit`, roles("school_admin"), ownSchool, async (c) => {
    const { publicId: schoolPublicId } = await readOwnSchool(c.var.schoolId)
    return editClassroomSettings(c, { actor: c.var.actor, schoolPublicId, classroomPublicId: c.req.param("public_id") })
  })

  router.on(["PATCH", "PUT"], PATH, roles("school_admin"), ownSchool, async (c) => {
    const { publicId: schoolPublicId } = await readOwnSchool(c.var.schoolId)
    const target = { actor: c.var.actor, schoolPublicId, classroomPublicId: c.req.param("public_id") }
    return updateClassroomSettings(c, target, (name) => t("school_admin.classroom_settings.update.saved", { name }))
  })
}
