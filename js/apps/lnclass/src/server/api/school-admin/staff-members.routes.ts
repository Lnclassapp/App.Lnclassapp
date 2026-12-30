import { RemoveSchoolStaffPolicy } from "@lnclass/domain/school/policies/remove-school-staff-policy"
import { ArchiveSchoolStaff } from "@lnclass/domain/school/use-cases/archive-school-staff"
import { t } from "#i18n/server.ts"
import { refuseStaff, staffDependencies } from "#server/api/teams/school-staff-block.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { flashOf } from "#server/http/responses.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { ownSchool } from "./base.ts"

/** Une direction en retire une autre de son établissement ; la page se relit : ligne partie, places recomptées. */
export default (router: Router): void => {
  router.delete("/api/school-admin/school/staff/:public_id", roles("school_admin"), ownSchool, async (c) => {
    const result = await new ArchiveSchoolStaff({
      ...staffDependencies(),
      schools: new SchoolRepository(),
      sessions: new SessionRepository(),
      policy: new RemoveSchoolStaffPolicy(),
    }).call({ actor: c.var.actor, targetPublicId: c.req.param("public_id") })
    if (!result.ok) return refuseStaff(c, result.code)
    const { user } = result.value
    return c.json({ flash: flashOf({ notice: t(`shared.school_staff.done.${user?.gender}`, { name: user?.displayName ?? "" }) }) })
  })
}
