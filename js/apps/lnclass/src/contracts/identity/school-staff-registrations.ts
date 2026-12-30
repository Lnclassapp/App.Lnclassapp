import { z } from "zod"
import { sentText } from "#contracts/teams/some-field.ts"

/** params.expect : aucun des champs attendus → 400 ; un champ absent reste au use case. */
export const SchoolStaffRegistrationBody = z
  .object({
    last_name: sentText,
    first_name: sentText,
    gender: sentText,
    contact: sentText,
    pin: sentText,
    pin_confirmation: sentText,
    school_code: sentText,
    position: sentText,
  })
  .refine((fields) => Object.values(fields).some((value) => value !== undefined))
