import { databaseTransaction } from "@lnclass/db"
import { ManageSchoolTeachersPolicy } from "@lnclass/domain/school/policies/manage-school-teachers-policy"
import { ReinstateTeacher } from "@lnclass/domain/school/use-cases/reinstate-teacher"
import { systemClock } from "@lnclass/domain/shared/clock"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { flashOf } from "#server/http/responses.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { TeacherMaterialRepository } from "#server/infrastructure/identity/repositories/teacher-material-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { TeacherDepartureRepository } from "#server/infrastructure/school/repositories/teacher-departure-repository.ts"
import { ownSchool } from "./base.ts"
import { refuseTeacher } from "./teacher-refusal.ts"

const TEXTS = "school_admin.teacher_reinstatements.create"

/** « Réintégrer » un enseignant retiré, sans confirmation ; la page relue n'a plus sa ligne. */
export default (router: Router): void => {
  router.post("/api/school-admin/teachers/:public_id/reinstatement", roles("school_admin"), ownSchool, async (c) => {
    const { actor, schoolId } = c.var
    const teacherPublicId = c.req.param("public_id")
    const users = new UserRepository()
    const result = await new ReinstateTeacher({
      users,
      schools: new SchoolRepository(),
      departures: new TeacherDepartureRepository(),
      auditLog: new AuditLogRepository(),
      policy: new ManageSchoolTeachersPolicy(),
      transaction: databaseTransaction,
      clock: systemClock,
      teacherMaterials: new TeacherMaterialRepository(),
    }).call({ actor, schoolId, teacherPublicId })
    if (result.ok) return c.json({ flash: flashOf({ notice: t(`${TEXTS}.done`, { name: result.value.displayName }) }) })
    // Tout autre refus de la base : il n'est plus à réintégrer, 404.
    if (result.code !== "conflict" || !result.errors.base?.includes("schools_limit")) return refuseTeacher(c, result.code)

    // Au plafond, sa ligne reste ; le message ne nomme aucun autre établissement (UDR-0100 §3.3).
    const teacher = await users.findByPublicId({ publicId: teacherPublicId })
    return c.json({ flash: flashOf({ alert: t(`${TEXTS}.schools_limit`, { name: teacher?.firstName ?? "" }) }) }, 422)
  })
}
