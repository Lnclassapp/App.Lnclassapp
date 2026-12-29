import { z } from "zod"
import { sentText } from "#contracts/teams/some-field.ts"

export type EditProfileNameModel = { values: { last_name: string; first_name: string } }

/** params.expect : aucun des champs attendus → 400 ; un champ absent reste au use case. */
export const ProfileNameBody = z
  .object({ last_name: sentText, first_name: sentText })
  .refine((fields) => Object.values(fields).some((value) => value !== undefined))
