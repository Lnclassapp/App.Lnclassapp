import { z } from "zod"

/** Lien valable, ou lecture limitée en débit : le formulaire, avec les erreurs du refus. schoolName : null pour l'équipe. */
export type InvitationFormModel = { schoolName: string | null; errors?: { base: string[] } }
/** Lien expiré, déjà servi ou révoqué. */
export type ExpiredInvitationModel = { expired: true }
export type InvitationModel = InvitationFormModel | ExpiredInvitationModel

export const InvitationAcceptanceBody = z.object({
  last_name: z.string().optional(),
  first_name: z.string().optional(),
  gender: z.string().optional(),
  pin: z.string().optional(),
  pin_confirmation: z.string().optional(),
})
