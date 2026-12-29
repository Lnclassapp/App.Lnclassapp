import { z } from "zod"
import { sentText } from "#contracts/teams/some-field.ts"

export const ProfileContactBody = z
  .object({ current_pin: sentText, contact: sentText, contact_confirmation: sentText })
  .refine((fields) => Object.values(fields).some((value) => value !== undefined))
