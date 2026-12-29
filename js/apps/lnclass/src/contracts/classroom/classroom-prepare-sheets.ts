import type { PrepareSheetHeading, PrepareSheetTargets } from "#contracts/catalog/prepare-sheets.ts"
import type { PaperExercise, SheetMedals, SheetSuccess } from "#contracts/catalog/sheets.ts"

/** GET /classrooms/:classroom_public_id/courses/:course_slug/feuilles/:sheet : le sujet lu depuis une classe, avec ses seules bascules. */
export type ClassroomPrepareSheetModel = PrepareSheetHeading & {
  classroomPublicId: string
  exercises: PaperExercise[]
  mode: "teacher" | "team"
  canAssign: boolean
  targets: PrepareSheetTargets | null
  success: Record<string, SheetSuccess>
  medals: Record<string, SheetMedals>
  /** Pour l'équipe seule. */
  studentsDone: Record<string, number> | null
}
