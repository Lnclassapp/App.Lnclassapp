import { z } from "zod"
import { sentText } from "#contracts/teams/some-field.ts"

/** params.expect : aucun des champs attendus → 400 ; un champ absent reste au use case. */
export const PinResetBody = z
  .object({
    contact: sentText,
    code: sentText,
    pin: sentText,
    pin_confirmation: sentText,
  })
  .refine((fields) => Object.values(fields).some((value) => value !== undefined))
