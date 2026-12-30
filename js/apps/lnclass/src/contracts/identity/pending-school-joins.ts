import { z } from "zod"

/** Sans établissement choisi, rien n'est envoyé : la saisie dit ce qui manque, pas un 400. */
export const SchoolJoinBody = z.object({ school_public_id: z.string().nullish().catch(undefined) })
