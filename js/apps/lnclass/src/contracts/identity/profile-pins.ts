import { z } from "zod"
import { sentText } from "#contracts/teams/some-field.ts"

export const ProfilePinBody = z
  .object({ current_pin: sentText, pin: sentText, pin_confirmation: sentText })
  .refine((fields) => Object.values(fields).some((value) => value !== undefined))
