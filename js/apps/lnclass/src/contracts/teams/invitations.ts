import { z } from "zod"
import { sentText, someField } from "./some-field.ts"

/** url : le lien personnel, rendu une seule fois. contact : « 01 00 00 00 09 ». */
export type CreatedInvitation = { contact: string; teamRole: string | null; url: string }

export const TeamInvitationBody = someField(z.object({ contact: sentText, team_role: sentText }))
