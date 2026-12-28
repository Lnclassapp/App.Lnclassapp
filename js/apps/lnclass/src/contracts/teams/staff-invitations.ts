import { z } from "zod"
import { someField } from "./some-field.ts"

export type NewStaffInvitationModel = { schoolPublicId: string; schoolName: string; schoolType: string }
/** Le lien n'est montré qu'une fois : il n'est ni dans le message flash, ni dans un cache. */
export type StaffInvitationCreated = { created: { url: string; contact: string; schoolName: string } }
export const StaffInvitationBody = someField(z.object({ contact: z.string().optional(), position: z.string().optional() }))
