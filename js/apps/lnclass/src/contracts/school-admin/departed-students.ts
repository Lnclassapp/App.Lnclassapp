import { z } from "zod"
import type { MedalCountsModel } from "./classrooms.ts"

/** Sans aucun identifiant d'élève : les lignes sont numérotées. */
export type DepartedStudentModel = {
  displayName: string
  classroomName: string
  levelName: string
  schoolYear: string
  submittedCount: number
  medals: MedalCountsModel
}
/** truncated : d'autres départs, plus anciens, ne sont pas dans la liste. */
export type DepartedStudentsModel = { schoolName: string | null; search: string; students: DepartedStudentModel[]; truncated: boolean }
export const DepartedStudentsQueryParams = z.object({ q: z.string().default("") })
