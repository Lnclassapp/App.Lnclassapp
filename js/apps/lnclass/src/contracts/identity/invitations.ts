import { z } from "zod"
import { sentText } from "#contracts/teams/some-field.ts"

/** Lien valable, ou lecture limitée en débit : le formulaire, avec les erreurs du refus. schoolName : null pour l'équipe. */
export type InvitationFormModel = { schoolName: string | null; errors?: { base: string[] } }
/** Lien expiré, déjà servi ou révoqué. */
export type ExpiredInvitationModel = { expired: true }
export type InvitationModel = InvitationFormModel | ExpiredInvitationModel

export const InvitationAcceptanceBody = z.object({
  last_name: sentText,
  first_name: sentText,
  gender: sentText,
  pin: sentText,
  pin_confirmation: sentText,
})
