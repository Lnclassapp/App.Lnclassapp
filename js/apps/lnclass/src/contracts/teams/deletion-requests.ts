import type { DeletionRequestStage } from "@lnclass/domain/identity/entities/deletion-request"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"

export type DeletionDue = { dueOn: CalendarDate; stage: DeletionRequestStage }
export type PendingDeletionRequest = DeletionDue & { requestedOn: CalendarDate }

/** GET /teams/accounts/:user_public_id/deletion-request : le bloc de la fiche du compte. */
export type DeletionRequestBlockModel = { request: PendingDeletionRequest | null }
/** GET /teams/accounts/:user_public_id/deletion-request/new ; contact : la recherche qui remontre la fiche du compte ; today : le jour du serveur, borne de la date. */
export type NewDeletionRequestModel = { publicId: string; displayName: string; contact: string | null; today: CalendarDate }
/** GET /teams/deletion-requests : la plus proche échéance d'abord. */
export type DeletionRequestRow = PendingDeletionRequest & { publicId: string; displayName: string; contact: string | null }
export type DeletionRequestsModel = { requests: DeletionRequestRow[] }

export const DeletionRequestBody = z.object({ requested_on: z.string() })
