import { z } from "zod"

/** params.expect : aucun des champs attendus → 400 ; un champ absent reste au use case. */
export const PinResetBody = z
  .object({
    contact: z.string().optional(),
    code: z.string().optional(),
    pin: z.string().optional(),
    pin_confirmation: z.string().optional(),
  })
  .refine((fields) => Object.values(fields).some((value) => value !== undefined))
