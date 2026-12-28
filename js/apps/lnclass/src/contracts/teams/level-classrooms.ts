import { z } from "zod"

/** « + » d'une ligne ; une série absente dit un niveau sans série. */
export const LevelClassroomBody = z.object({ level: z.string().nullish(), series: z.string().nullish() })
