import { z } from "zod"

export type EditProfileNameModel = { values: { last_name: string; first_name: string } }

/** params.expect : aucun des champs attendus → 400 ; un champ absent reste au use case. */
export const ProfileNameBody = z
  .object({ last_name: z.string().optional(), first_name: z.string().optional() })
  .refine((fields) => Object.values(fields).some((value) => value !== undefined))
