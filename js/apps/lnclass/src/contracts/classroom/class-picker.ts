import type { LevelClassroomRow } from "#contracts/school/level-classrooms.ts"
import type { SchoolLevelRow } from "#contracts/school/school-levels.ts"
import type { SchoolSearchModel } from "#contracts/school/school-searches.ts"

/** La cascade établissement → niveau → classe. levels, classrooms : null tant que leur parent n'est pas choisi. */
export type ClassPickerModel = {
  search: SchoolSearchModel
  levels: SchoolLevelRow[] | null
  levelSlug: string | null
  classrooms: LevelClassroomRow[] | null
  classroomPublicId: string | null
}

export type FormErrors = Record<string, string[]>
