import { z } from "zod"

/** Une série absente n'est trouvée nulle part : 404, comme en Rails, qui lit aussi une liste d'une série. */
export const LevelSeriesBody = z.object({
  series_slug: z
    .union([z.string(), z.tuple([z.string()]).transform(([slug]) => slug)])
    .default("")
    .catch(""),
})
