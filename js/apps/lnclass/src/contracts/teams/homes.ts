import type { InboxItemKind } from "@lnclass/domain/analytics/entities/inbox-item"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { DeletionDue } from "./deletion-requests.ts"

/** Une ligne de « À traiter » ; account : vide si l'auteur n'a pas de nom ; due : l'échéance d'une demande de suppression, null ailleurs. */
export type TeamInboxItem = { kind: InboxItemKind; reference: string; account: string; ageDays: number; due: DeletionDue | null }
export type ArchivedStaffRow = { name: string; gender: string; schoolPublicId: string; schoolName: string; archivedOn: CalendarDate }

/** GET /teams */
export type TeamHomeModel = {
  today: CalendarDate
  /** Du plus ancien au plus récent ; capped : il y en a au-delà du plafond de lecture. */
  inbox: { shown: TeamInboxItem[]; folded: TeamInboxItem[]; capped: boolean }
  /** change : en pourcentage entier contre les mêmes jours de S-1 ; null sans point de comparaison. */
  pulse: { learners: number | null; change: number | null }
  figures: { signups: number; activeTeachers: number | null; atRisk: number }
  canInvite: boolean
  canManageBlog: boolean
  canManageCrm: boolean
  /** Les plus récentes ; more : combien d'autres. */
  archivedStaff: { shown: ArchivedStaffRow[]; more: number }
}
