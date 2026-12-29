import { databaseTransaction } from "@lnclass/db"
import { ManageSchoolTeachersPolicy } from "@lnclass/domain/school/policies/manage-school-teachers-policy"
import { DetachTeacher } from "@lnclass/domain/school/use-cases/detach-teacher"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { TeacherRemovalModel, TeachersModel } from "#contracts/school-admin/teachers.ts"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { flashOf, notFound, sendResult } from "#server/http/responses.ts"
import { AssignmentRepository } from "#server/infrastructure/classroom/repositories/assignment-repository.ts"
import { TeachingRepository } from "#server/infrastructure/classroom/repositories/teaching-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { SchoolTeachersQuery } from "#server/infrastructure/school/queries/school-teachers-query.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { TeacherDepartureRepository } from "#server/infrastructure/school/repositories/teacher-departure-repository.ts"
import { gestureAllowed, ownSchool, rankNote, readOwnSchool } from "./base.ts"
import { materialModel } from "./material-model.ts"
import { refuseTeacher } from "./teacher-refusal.ts"

/** « Enseignants » de la direction, la confirmation de leur retrait et le retrait. */
export default (router: Router): void => {
  router.get("/api/school-admin/teachers", roles("school_admin"), ownSchool, async (c) => {
    const { actor, schoolId } = c.var
    const { schoolName, teachers } = await new SchoolTeachersQuery().call({ schoolId })
    const standing = { actor, school: await readOwnSchool(schoolId) }
    const manageable = gestureAllowed(new ManageSchoolTeachersPolicy(), standing)
    return c.json({
      schoolName,
      teachers: teachers.map(({ publicId, name, materials, classroomNames }) => ({
        publicId,
        name,
        materials: materials.map(materialModel),
        classroomNames,
      })),
      manageable,
      rankNote: rankNote(standing, { allowed: manageable, hideable: teachers.length > 0 }),
    } satisfies TeachersModel)
  })

  // La policy du retrait passe avant toute lecture de l'enseignant.
  router.get("/api/school-admin/teachers/:public_id/removal", roles("school_admin"), ownSchool, async (c) => {
    const { actor, schoolId } = c.var
    const school = await new SchoolRepository().findById({ id: schoolId })
    return sendResult(c, new ManageSchoolTeachersPolicy().call({ actor, school }), async () => {
      const teacher = await new SchoolTeachersQuery().teacher({ schoolId, publicId: c.req.param("public_id") })
      if (teacher === null) return notFound(c)
      const { publicId, firstName, name } = teacher
      return { publicId, firstName, name } satisfies TeacherRemovalModel
    })
  })

  router.delete("/api/school-admin/teachers/:public_id", roles("school_admin"), ownSchool, async (c) => {
    const { actor, schoolId } = c.var
    const result = await new DetachTeacher({
      schools: new SchoolRepository(),
      users: new UserRepository(),
      teachings: new TeachingRepository(),
      assignments: new AssignmentRepository(),
      departures: new TeacherDepartureRepository(),
      auditLog: new AuditLogRepository(),
      policy: new ManageSchoolTeachersPolicy(),
      transaction: databaseTransaction,
      clock: systemClock,
    }).call({ actor, schoolId, teacherPublicId: c.req.param("public_id") })
    if (!result.ok) return refuseTeacher(c, result.code)
    const { teacher, assignmentsArchived } = result.value
    const notice = t("school_admin.teachers.destroy.detached", { name: teacher.displayName, count: assignmentsArchived })
    return c.json({ flash: flashOf({ notice }) })
  })
}
