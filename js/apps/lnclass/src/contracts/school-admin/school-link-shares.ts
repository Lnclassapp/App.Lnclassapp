import { z } from "zod"

/** teacher : l'enseignant à saluer par son prénom, lu dans cet établissement seulement. */
export const SchoolLinkShareQueryParams = z.object({ teacher: z.string().default("") })
