import type { FollowUpReason } from "@lnclass/domain/crm/entities/follow-up-signals"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"

/** Une relance ouverte de l'école affichée. */
export type SchoolFollowUpRow = {
  publicId: string
  /** null : destinataire indisponible (parti de l'équipe ou anonymisé). */
  assigneeName: string | null
  dueOn: CalendarDate
  reason: string
  /** L'admin et le responsable de l'école seuls. */
  reassignable: boolean
}
export type FollowUpRow = SchoolFollowUpRow & { schoolPublicId: string; schoolName: string; drenaName: string }

/** GET /teams/schools/:school_public_id/follow-ups : le bloc « Relances ouvertes » de la fiche. */
export type SchoolFollowUpsModel = { schoolPublicId: string; today: CalendarDate; followUps: SchoolFollowUpRow[] }

export type SignalRow = {
  schoolPublicId: string
  schoolName: string
  drenaName: string
  /** Seulement avec « Toutes les écoles ». */
  ownerName?: string | null
  reasons: FollowUpReason[]
}
export type PageOf<Row> = { rows: Row[]; page: number; pages: number }
export type FollowUpsTab = "signals" | "mine" | "orphans"
/** GET /teams/follow-ups?tab&scope&signals_page&mine_page&orphans_page */
export type FollowUpsModel = {
  today: CalendarDate
  tab: FollowUpsTab
  allSchools: boolean
  signals: PageOf<SignalRow>
  mine: PageOf<FollowUpRow>
  /** « Sans destinataire », pour l'admin seul. */
  orphans: PageOf<FollowUpRow> | null
}

export type Member = { publicId: string; name: string }
/** GET /teams/schools/:school_public_id/follow-ups/new */
export type NewFollowUpModel = { schoolPublicId: string; members: Member[]; values: { due_on: CalendarDate; assignee_public_id: string } }

const text = z.string().nullable().default(null).catch(null)
export const FollowUpBody = z.object({ due_on: text, assignee_public_id: text, reason: text })
