import { z } from "zod"

/** Vide : plus de responsable. */
export const OwnerBody = z.object({ owner_public_id: z.string().nullable().default(null).catch(null) })
