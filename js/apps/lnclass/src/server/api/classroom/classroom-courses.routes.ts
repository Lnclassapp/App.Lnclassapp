import { ReadClassroomLessonPolicy } from "@lnclass/domain/classroom/policies/read-classroom-lesson-policy"
import type { ClassroomCourseModel } from "#contracts/classroom/classroom-courses.ts"
import { revisionModel } from "#server/api/catalog/revision-model.ts"
import { prepareModel, teacherGaps } from "#server/api/catalog/sheet-models.ts"
import { queryParam } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { ClassroomGapsQuery } from "#server/infrastructure/assessment/queries/classroom-gaps-query.ts"
import { PrepareSheetsQuery } from "#server/infrastructure/catalog/queries/prepare-sheets-query.ts"
import { RevisionSheetQuery } from "#server/infrastructure/catalog/queries/revision-sheet-query.ts"
import { ClassroomCourseQuery } from "#server/infrastructure/classroom/queries/classroom-course-query.ts"
import { ClassroomHeaderQuery } from "#server/infrastructure/classroom/queries/classroom-header-query.ts"

export default (router: Router): void => {
  // La leçon vue depuis une classe (CL-11). Comme la page de la classe : l'élève lit ses cours sur ses propres pages.
  router.get("/api/classrooms/:classroom_public_id/courses/:course_slug", roles("teacher", "team", "school_admin"), async (c) => {
    const { actor } = c.var
    const { classroom_public_id: publicId, course_slug: courseSlug } = c.req.param()
    const classroom = await new ClassroomHeaderQuery().call({ publicId })
    // Une classe archivée n'a plus de page, quel que soit le rôle ; elle se restaure (ADR-0088).
    if (!classroom || classroom.status === "archived") return notFound(c)

    return sendResult(c, new ReadClassroomLessonPolicy().call({ actor, classroom }), async (): Promise<Response | ClassroomCourseModel> => {
      const row = await new ClassroomCourseQuery().call({ classroomPublicId: publicId, courseSlug })
      if (!row) return notFound(c)

      const { name, subtitle, levelName, seriesName, materialName, materialCategory } = row.course
      const base = { classroomPublicId: publicId, courseSlug: row.course.slug }
      const revision = await new RevisionSheetQuery().call({ courseSlug, actor })
      const classGaps = await new ClassroomGapsQuery().detailsForCourse({
        classroomPublicId: publicId,
        courseSlug,
        schoolYear: classroom.schoolYear,
      })
      const sheet = () => revisionModel(revision, { isTeam: actor.isTeam, classGaps })
      if (actor.isTeacher && queryParam(c, "view") === "revision") return { ...base, view: "revision", courseName: name, revision: sheet() }

      const prepare = await new PrepareSheetsQuery().call({ courseSlug, actor })
      if (actor.isTeacher)
        return {
          ...base,
          view: "teacher",
          lesson: {
            course: { name, subtitle, levelName, seriesName, materialName },
            classroomName: classroom.name,
            hasRevision: revision.kind === "sheet",
            gaps: teacherGaps(classGaps),
            prepare: prepareModel(prepare, { classroomPublicId: publicId }),
          },
        }
      return {
        ...base,
        view: "staff",
        classroomName: classroom.name,
        schoolName: classroom.schoolName,
        course: { name, subtitle, levelName, seriesName, materialName, materialCategory },
        revision: sheet(),
        prepare: prepareModel(prepare),
      }
    })
  })
}
