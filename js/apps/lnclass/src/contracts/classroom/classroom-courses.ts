import type { RevisionLessonModel } from "#contracts/catalog/revision-sheets.ts"
import type { PrepareModel, TeacherLessonModel } from "#contracts/catalog/sheets.ts"

/** GET /classrooms/:classroom_public_id/courses/:course_slug : la leçon vue depuis une classe, selon qui la lit. */
export type ClassroomCourseModel = { classroomPublicId: string; courseSlug: string } & (
  | { view: "teacher"; lesson: TeacherLessonModel }
  /** L'enseignant, « ?view=revision ». */
  | { view: "revision"; courseName: string; revision: RevisionLessonModel | null }
  /** L'équipe et la direction. */
  | {
      view: "staff"
      classroomName: string
      schoolName: string
      course: {
        name: string
        subtitle: string | null
        levelName: string
        seriesName: string | null
        materialName: string
        materialCategory: string
      }
      revision: RevisionLessonModel | null
      prepare: PrepareModel
    }
)
