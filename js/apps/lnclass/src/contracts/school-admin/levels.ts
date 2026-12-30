import { z } from "zod"
import type { MedalCountsModel } from "./classrooms.ts"

type LevelClassroom = { publicId: string; name: string; studentsCount: number; teachersCount: number }
/** Une classe archivée ne montre que son effectif : elle n'a pas de page. */
export type LevelClassroomModel =
  | (LevelClassroom & { archived: true })
  | (LevelClassroom & { archived: false; assignmentsCount: number; submittedCount: number; medals: MedalCountsModel })

/** Les classes d'un niveau ; les totaux ne comptent pas les archivées. */
export type DirectionLevelModel = {
  name: string
  slug: string
  activeCount: number
  studentsCount: number
  teachersCount: number
  classrooms: LevelClassroomModel[]
  olderArchivesCount: number
  archivesShown: boolean
  /** Les menus d'archivage : accordés par la policy de la structure. */
  manageable: boolean
  rankNote: string | null
}
export const DirectionLevelQueryParams = z.object({ archives: z.string().optional() })
