import { RemoveSchoolStaffPolicy } from "@lnclass/domain/school/policies/remove-school-staff-policy"
import { ArchiveSchoolStaff } from "@lnclass/domain/school/use-cases/archive-school-staff"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf } from "#server/http/responses.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { findStaff, refuseStaff, staffDependencies } from "./school-staff-block.ts"

/** Retirer une direction depuis la fiche de son établissement. */
export default (router: Router): void => {
  router.delete("/api/teams/schools/:school_public_id/staff/:public_id", team(), async (c) => {
    const found = await findStaff(c.req.param("school_public_id"), c.req.param("public_id"))
    if (!found) return refuseStaff(c, "not_found")
    const result = await new ArchiveSchoolStaff({
      ...staffDependencies(),
      schools: new SchoolRepository(),
      sessions: new SessionRepository(),
      policy: new RemoveSchoolStaffPolicy(),
    }).call({ actor: c.var.actor, targetPublicId: found.target.userPublicId })
    if (!result.ok) return refuseStaff(c, result.code)
    const { user } = result.value
    return c.json({ flash: flashOf({ notice: t(`shared.school_staff.done.${user?.gender}`, { name: user?.displayName ?? "" }) }) })
  })
}
