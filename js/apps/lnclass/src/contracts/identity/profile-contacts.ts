import { z } from "zod"

export const ProfileContactBody = z
  .object({ current_pin: z.string().optional(), contact: z.string().optional(), contact_confirmation: z.string().optional() })
  .refine((fields) => Object.values(fields).some((value) => value !== undefined))
