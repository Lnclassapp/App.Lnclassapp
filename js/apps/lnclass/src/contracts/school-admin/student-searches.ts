import { z } from "zod"

export type FoundStudentModel = { displayName: string; classroomPublicId: string; classroomName: string; levelName: string }
/** searchable : 3 lettres au moins ; truncated : d'autres élèves portent ce nom. */
export type StudentSearchModel = { search: string; searchable: boolean; students: FoundStudentModel[]; truncated: boolean }
export const StudentSearchQueryParams = z.object({ q: z.string().default("") })
