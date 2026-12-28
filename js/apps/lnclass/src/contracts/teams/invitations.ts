import { z } from "zod"
import { someField } from "./some-field.ts"

/** url : le lien personnel, rendu une seule fois. contact : « 01 00 00 00 09 ». */
export type CreatedInvitation = { contact: string; teamRole: string | null; url: string }

export const TeamInvitationBody = someField(z.object({ contact: z.string().optional(), team_role: z.string().optional() }))
