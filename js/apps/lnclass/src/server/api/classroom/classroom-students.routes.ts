import { databaseTransaction } from "@lnclass/db"
import { RecordUsagePolicy } from "@lnclass/domain/analytics/policies/record-usage-policy"
import { RecordView } from "@lnclass/domain/analytics/use-cases/record-view"
import { Grading } from "@lnclass/domain/assessment/entities/grading"
import { ManageClassroomMembersPolicy } from "@lnclass/domain/classroom/policies/manage-classroom-members-policy"
import { ReadClassroomPolicy } from "@lnclass/domain/classroom/policies/read-classroom-policy"
import { RemoveStudent } from "@lnclass/domain/classroom/use-cases/remove-student"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { RemoveStudentBody, type StudentFileModel, StudentFileQueryParams } from "#contracts/classroom/classroom-students.ts"
import { t } from "#i18n/server.ts"
import { accountPhotoUrl } from "#server/api/identity/account-photo-url.ts"
import { readJson, readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { flashOf, notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { ClassroomHeaderQuery } from "#server/infrastructure/classroom/queries/classroom-header-query.ts"
import { StudentFileQuery } from "#server/infrastructure/classroom/queries/student-file-query.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"

const PATH = "/api/classrooms/:classroom_public_id/students/:student_public_id"

/** Aucune médaille gagnée : la copie est « À refaire », sans note. */
const gradeOf = (best: number | null, medal: string | null): number | null =>
  medal === null || best === null ? null : Grading.gradeOn20(best)

export default (router: Router): void => {
  // La policy passe avant toute lecture de l'élève : un enseignant d'une autre classe reçoit 403, jamais un indice de présence (ADR-0097).
  router.get(PATH, roles("teacher", "school_admin", "team"), async (c) => {
    const { actor } = c.var
    const { classroom_public_id: classroomPublicId, student_public_id: studentPublicId } = c.req.param()
    const classroom = await new ClassroomHeaderQuery().call({ publicId: classroomPublicId })
    if (classroom === null || classroom.status === "archived") return notFound(c)

    return sendResult(c, new ReadClassroomPolicy().call({ actor, classroom }), async (): Promise<Response | StudentFileModel> => {
      const teacherId = actor.isTeacher ? actor.userId : null
      const file = await new StudentFileQuery().call({ classroomPublicId, studentPublicId, teacherId })
      if (file === null) return notFound(c)

      // ADR-0154 : la consultation s'écrit après la policy et la lecture de la fiche, jamais avant.
      await new RecordView({ eventLog: new EventLogRepository(), policy: new RecordUsagePolicy(), clock: systemClock }).call({
        actor,
        object: "student",
        objectId: studentPublicId,
        classroomId: classroom.id,
      })
      const { student, counts } = file
      return {
        classroom: { publicId: classroomPublicId, name: classroom.name },
        student: {
          publicId: student.publicId,
          displayName: student.displayName,
          contact: student.contact,
          photoUrl: accountPhotoUrl(student.publicId, student.photoVersion),
          joinedOn: toCalendarDate(student.joinedAt),
        },
        doneCount: counts.done,
        assignedCount: counts.assigned,
        badgeCounts: file.badgeCounts,
        // La note et la médaille de chaque exercice (UDR-0207) ; ni palier de maîtrise, ni moyenne.
        assignments: file.assignments.map(({ best, category: _category, ...assignment }) => ({
          ...assignment,
          gradeOn20: gradeOf(best, assignment.medal),
        })),
        selfPractice: file.selfPractice.map(({ scorePercent, completedAt, ...row }) => ({
          ...row,
          gradeOn20: gradeOf(scorePercent, row.medal),
          completedOn: toCalendarDate(completedAt),
        })),
        selfPracticeTotal: file.selfPracticeTotal,
        selfPracticeDays: StudentFileQuery.SELF_PRACTICE_DAYS,
        canRemove: new ManageClassroomMembersPolicy().call({ actor, classroom }).ok,
        removing: readQuery(c, StudentFileQueryParams).remove.trim() !== "",
      }
    })
  })

  // Un second retrait répond comme le premier, sans erreur (IL-21). Depuis une liste, la page se relit : ligne, titre et comptes.
  router.delete(PATH, roles("teacher", "school_admin", "team"), async (c) => {
    const { actor } = c.var
    const { origin } = await readJson(c, RemoveStudentBody)
    const { classroom_public_id: classroomPublicId, student_public_id: studentPublicId } = c.req.param()
    const removal = new RemoveStudent({
      classrooms: new ClassroomRepository(),
      memberships: new MembershipRepository(),
      users: new UserRepository(),
      policy: new ManageClassroomMembersPolicy(),
      transaction: databaseTransaction,
      clock: systemClock,
    })
    return sendResult(c, await removal.call({ actor, classroomPublicId, studentPublicId }), ({ classroom, student }) => {
      const notice = t("classroom.classrooms.roster.removed", { name: student.displayName })
      if (origin !== "file") return { flash: flashOf({ notice }) }
      // La fiche n'existe plus : la direction retrouve sa page de classe (ADR-0065) ; l'enseignant et l'équipe, celle-ci.
      return redirectTo(c, `${actor.isSchoolAdmin ? "/school-admin" : ""}/classrooms/${classroom.publicId}`, { notice })
    })
  })
}
