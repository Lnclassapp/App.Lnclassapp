import type { CalendarDate } from "../../shared/calendar-date.ts"

export type AarrrStep = "visits" | "signups" | "first_lesson_read" | "first_exercise_completed" | "active_week_2" | "card_activated"

/** count : null si la marche n'est pas mesurée sur la période, jamais 0. */
export type AarrrFunnelStep = { readonly step: AarrrStep; readonly count: number | null; readonly since: CalendarDate | null }

/** Bornes incluses, jours d'Abidjan ; null : tous les établissements, toutes les classes (sans effet sans établissement). */
export type AarrrFilters = { from: CalendarDate; to: CalendarDate; schoolId?: number | null; classroomId?: number | null }

/** L'entonnoir des élèves (onglet « Entonnoirs » du Cockpit). */
export interface AarrrReadPort {
  /** Les six marches, dans l'ordre d'AarrrStep ; active_week_2 : actif au moins un jour entre J8 et J14 après l'inscription. */
  funnel(filters: AarrrFilters): Promise<readonly AarrrFunnelStep[]>
}
