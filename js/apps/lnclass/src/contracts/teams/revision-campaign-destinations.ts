import { z } from "zod"

/** Rails lit la valeur brute (.to_s) : une autre forme n'est pas vide, elle est invalide. */
export const RevisionCampaignDestinationBody = z.object({ whatsapp_url: z.string().optional().catch("[]") })
