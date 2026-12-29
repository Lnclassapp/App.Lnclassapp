import { z } from "zod"

/** Une valeur d'une autre forme devient son texte (to_s) : elle ne désigne aucun niveau, 422 comme en Rails. */
const slug = z
  .string()
  .nullish()
  .catch(({ value }) => JSON.stringify(value))

/** « + » d'une ligne ; une série absente dit un niveau sans série. */
export const LevelClassroomBody = z.object({ level: slug, series: slug })
