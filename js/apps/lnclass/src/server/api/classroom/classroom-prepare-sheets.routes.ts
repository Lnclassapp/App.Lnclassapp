import { ReadClassroomLessonPolicy } from "@lnclass/domain/classroom/policies/read-classroom-lesson-policy"
import type { ClassroomPrepareSheetModel } from "#contracts/classroom/classroom-prepare-sheets.ts"
import { t } from "#i18n/server.ts"
import { sheetHeading, targetsOf } from "#server/api/catalog/prepare-sheet-models.ts"
import { paperExercises } from "#server/api/catalog/sheet-models.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { ClassExerciseMedalsQuery } from "#server/infrastructure/assessment/queries/class-exercise-medals-query.ts"
import { ClassExerciseSuccessQuery } from "#server/infrastructure/assessment/queries/class-exercise-success-query.ts"
import { ExerciseStudentsDoneQuery } from "#server/infrastructure/assessment/queries/exercise-students-done-query.ts"
import { PrepareSheetsQuery } from "#server/infrastructure/catalog/queries/prepare-sheets-query.ts"
import { ClassroomCourseQuery } from "#server/infrastructure/classroom/queries/classroom-course-query.ts"
import { ClassroomHeaderQuery } from "#server/infrastructure/classroom/queries/classroom-header-query.ts"

export default (router: Router): void => {
  // Le sujet d'une feuille lu depuis une classe, avec les bascules de cette classe ; l'élève lit ses devoirs sur ses propres pages.
  router.get(
    "/api/classrooms/:classroom_public_id/courses/:course_slug/feuilles/:sheet",
    roles("teacher", "team", "school_admin"),
    async (c) => {
      const { actor } = c.var
      const { classroom_public_id: classroomPublicId, course_slug: courseSlug, sheet: domId } = c.req.param()
      const classroom = await new ClassroomHeaderQuery().call({ publicId: classroomPublicId })
      if (!classroom || classroom.status === "archived") return notFound(c)

      const access = new ReadClassroomLessonPolicy().call({ actor, classroom })
      return sendResult(c, access, async ({ canAssign }): Promise<Response | ClassroomPrepareSheetModel> => {
        const row = await new ClassroomCourseQuery().call({ classroomPublicId, courseSlug })
        if (!row) return notFound(c)

        const prepare = await new PrepareSheetsQuery().call({ courseSlug, actor, classroomPublicId })
        const sheet = prepare.sheet(domId)
        if (!sheet)
          return redirectTo(c, `/classrooms/${classroomPublicId}/courses/${courseSlug}`, { alert: t("catalog.courses.sheets.gone") })

        const exerciseIds = sheet.exercises.map(({ publicId }) => publicId)
        const success = await new ClassExerciseSuccessQuery().call({ classroomPublicId, exerciseIds })
        const medals = await new ClassExerciseMedalsQuery().call({ classroomPublicId, exerciseIds })
        return {
          ...sheetHeading(prepare, sheet, row.course),
          classroomPublicId,
          exercises: paperExercises(sheet.exercises, { named: true, status: actor.isTeam }),
          mode: actor.isTeam ? "team" : "teacher",
          canAssign,
          targets: targetsOf(prepare, sheet, classroomPublicId),
          success: Object.fromEntries(
            [...success].map(([id, { presentCount, doneCount, passedCount }]) => [id, { presentCount, doneCount, passedCount }]),
          ),
          medals: Object.fromEntries(medals),
          studentsDone: actor.isTeam
            ? Object.fromEntries(await new ExerciseStudentsDoneQuery().call({ exercisePublicIds: exerciseIds }))
            : null,
        }
      })
    },
  )
}
