import { z } from "zod"

/** params.expect : aucun des champs attendus → 400 ; un champ absent reste au use case. */
export const SchoolStaffRegistrationBody = z
  .object({
    last_name: z.string().optional(),
    first_name: z.string().optional(),
    gender: z.string().optional(),
    contact: z.string().optional(),
    pin: z.string().optional(),
    pin_confirmation: z.string().optional(),
    school_code: z.string().optional(),
    position: z.string().optional(),
  })
  .refine((fields) => Object.values(fields).some((value) => value !== undefined))
