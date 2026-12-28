import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { InboxItem } from "../entities/inbox-item.ts"
import type { SchoolWeek } from "../entities/school-week.ts"

/** L'accueil de l'équipe : « À traiter », inscrits du jour, apprenants, établissements à risque. */
export interface TeamInboxReadPort {
  /** Du plus ancien au plus récent : signalements des Révisions, enseignants sans code en attente, demandes de suppression ouvertes. */
  pendingItems(input: { limit: number }): Promise<readonly InboxItem[]>
  /** Inscriptions du jour, tous rôles. */
  signupsOn(input: { date: CalendarDate }): Promise<number>
  /** Élèves apprenants distincts (au moins un exercice terminé), bornes incluses ; null sans donnée. */
  learnersBetween(input: { from: CalendarDate; to: CalendarDate }): Promise<number | null>
  /** Établissements à risque (SchoolTrend) de la semaine. */
  atRiskSchoolsCount(input: { week: SchoolWeek }): Promise<number>
}
