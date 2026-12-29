import { ReadClassroomPolicy } from "@lnclass/domain/classroom/policies/read-classroom-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { StudentClassroomModel } from "#contracts/classroom/student-classrooms.ts"
import { behavior } from "#server/api/analytics/behavior.ts"
import { qrDrawing } from "#server/api/identity/qr-drawing.ts"
import { baseUrl } from "#server/http/client.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { RemediationProposalsQuery } from "#server/infrastructure/assessment/queries/remediation-proposals-query.ts"
import { ClassroomHeaderQuery } from "#server/infrastructure/classroom/queries/classroom-header-query.ts"
import { StudentAssignedSheetsQuery } from "#server/infrastructure/classroom/queries/student-assigned-sheets-query.ts"
import { StudentClassroomQuery, type StudentClassroomQueryRow } from "#server/infrastructure/classroom/queries/student-classroom-query.ts"
import { teacherSignupUrl } from "./teacher-signup-url.ts"

export default (router: Router): void => {
  // « Ma classe » ; sans classe active, l'accueil propose d'en choisir une.
  router.get("/api/students/classroom", roles("student"), async (c) => {
    const { actor } = c.var
    const row = await new StudentClassroomQuery().call({ studentId: actor.userId })
    if (row === null) return redirectTo(c, "/students")

    const classroom = await new ClassroomHeaderQuery().call({ publicId: row.publicId })
    if (classroom === null) return notFound(c)
    // Les devoirs ne se lisent qu'une fois la lecture de la classe accordée : jamais ceux d'une autre classe.
    return sendResult(c, new ReadClassroomPolicy().call({ actor, classroom }), async () => {
      const model = await studentClassroom(c, actor, row)
      const { assignedSheets, pendingGaps, treatedExercises, courses } = model
      // Rien à faire ni à lire : noté une fois par jour ; la page ne dépend pas du journal.
      if ([assignedSheets, pendingGaps, treatedExercises, courses].every(({ length }) => length === 0))
        await behavior().emptyStateSeen({ actor, screen: "student_classroom" })
      return model
    })
  })
}

async function studentClassroom(c: AppContext, actor: Actor, row: StudentClassroomQueryRow): Promise<StudentClassroomModel> {
  const sheets = await new StudentAssignedSheetsQuery().call({ actor })
  const proposals = await new RemediationProposalsQuery().call({ studentId: actor.userId })
  const schoolUrl = `${baseUrl(c)}/ecole/${row.schoolPublicId}`
  return {
    classroomName: row.classroomName,
    levelName: row.levelName,
    seriesName: row.seriesName,
    schoolName: row.schoolName,
    schoolYear: row.schoolYear,
    school: { url: schoolUrl, qr: qrDrawing(schoolUrl, "M") },
    teacherSignupUrl: row.hasTeacher ? null : teacherSignupUrl(c),
    assignedSheets: sheets.map(({ domId, kind, number, notion, assignedOn, dueOn, exercises }) => ({
      domId,
      kind,
      number,
      notion,
      assignedOn,
      dueOn,
      rendered: exercises.every(({ copy }) => copy !== null),
    })),
    pendingGaps: row.pendingGaps.map(({ essentialName, essentialSlug, courseSlug }) => ({
      essentialName,
      essentialSlug,
      courseSlug,
      exercisePublicId: proposals.get(essentialSlug)?.exercisePublicId ?? null,
    })),
    courses: row.courses.map(({ slug, name, materialName, materialSlug, assignedCount }) => ({
      slug,
      name,
      materialName,
      materialSlug,
      assignedCount,
    })),
    treatedExercises: row.treatedExercises.map((exercise) => ({
      lastSessionPublicId: exercise.lastSessionPublicId,
      title: exercise.title,
      materialName: exercise.materialName,
      materialSlug: exercise.materialSlug,
      exerciseType: exercise.exerciseType,
      bestScorePercent: exercise.bestScorePercent,
      medal: exercise.badgeLevel,
    })),
  }
}
