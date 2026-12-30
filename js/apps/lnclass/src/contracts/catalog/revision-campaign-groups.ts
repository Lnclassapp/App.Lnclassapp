import { z } from "zod"

/** GET /r/:short_path/groupe : l'emplacement du lien ; la réponse est une redirection vers le groupe WhatsApp servi. */
export const GroupLinkQuery = z.object({ from: z.string().optional() })
export const GROUP_PLACEMENTS = ["sheet", "result", "print"] as const
