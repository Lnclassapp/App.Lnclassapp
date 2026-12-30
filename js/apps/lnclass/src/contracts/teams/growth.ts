import { z } from "zod"

/** GET /teams/growth : l'ancienne page « Croissance » ne fait plus que renvoyer au tableau de bord. */
export const GrowthQueryParams = z.object({ period: z.string().optional() })
