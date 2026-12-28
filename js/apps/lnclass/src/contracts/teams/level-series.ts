import { z } from "zod"

/** Une série absente n'est trouvée nulle part : 404, comme en Rails. */
export const LevelSeriesBody = z.object({ series_slug: z.string().default("") })
