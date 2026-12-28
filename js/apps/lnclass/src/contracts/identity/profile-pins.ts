import { z } from "zod"

export const ProfilePinBody = z
  .object({ current_pin: z.string().optional(), pin: z.string().optional(), pin_confirmation: z.string().optional() })
  .refine((fields) => Object.values(fields).some((value) => value !== undefined))
