import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { SchoolWeek } from "../entities/school-week.ts"

export type CockpitActivation = { readonly signups: number; readonly activated: number }
export type CockpitRetention = { readonly cohort: number; readonly retained: number }
export type CockpitInflow = {
  readonly sources: readonly { readonly source: string; readonly count: number }[]
  readonly cardsActivated: number
}

type Weeks = { weeks: readonly SchoolWeek[] }

/** Les leviers du Cockpit ; les clés sont les lundis, une par semaine demandée. Actifs et apprenants : WeeklyActivesReadPort. */
export interface CockpitReadPort {
  /** Inscrits de chaque semaine et part activée (1er exercice sous 7 jours). */
  activation(input: Weeks): Promise<ReadonlyMap<CalendarDate, CockpitActivation>>
  /** Rétention S+1 : élèves inscrits la semaine précédente (la cohorte) et ceux actifs dans la semaine. */
  retention(input: Weeks): Promise<ReadonlyMap<CalendarDate, CockpitRetention>>
  /** Classes avec au moins CockpitRules.ACTIVE_CLASS_MIN_LEARNERS élèves apprenants. */
  activeClasses(input: Weeks): Promise<ReadonlyMap<CalendarDate, number>>
  /** Inscrits de la semaine par source (du plus fréquent ; source absente dite « direct ») et cartes activées. */
  inflow(input: { week: SchoolWeek }): Promise<CockpitInflow>
}
