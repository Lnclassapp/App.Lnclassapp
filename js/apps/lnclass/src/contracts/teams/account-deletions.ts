import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"

/** GET /teams/accounts/:user_public_id/deletion/new ; requestedOn : la demande enregistrée à sa réception, s'il y en a une. */
export type NewAccountDeletionModel = { publicId: string; displayName: string; requestedOn: CalendarDate | null }
/** POST /teams/accounts/:user_public_id/deletion */
export type AccountDeleted = { requestedOn: CalendarDate }

export const AccountDeletionBody = z.object({ requested_on: z.string() })
