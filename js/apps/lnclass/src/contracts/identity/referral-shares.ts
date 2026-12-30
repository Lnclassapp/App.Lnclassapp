import { z } from "zod"

/** Un clic « Partager » ; la réponse est vide : 204, ou 422 pour un canal inconnu. */
export const ReferralShareBody = z.object({ channel: z.string().nullish().catch(undefined) })
