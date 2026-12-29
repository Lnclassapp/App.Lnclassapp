import { z } from "zod"

export const RevisionCampaignDestinationBody = z.object({ whatsapp_url: z.string().optional() })
