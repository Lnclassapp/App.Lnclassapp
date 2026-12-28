import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { ActivityRole } from "../entities/activity-rules.ts"

export type DayCounts = {
  readonly students: number
  readonly teachers: number
  readonly schoolAdmins: number
  readonly signups: number
  readonly exercises: number
}
export type DayActives = { readonly day: CalendarDate; readonly dau: number; readonly wau: number; readonly mau: number }
/** returns : { 1..30 → revenus ce jour-là } */
export type CohortReturns = { readonly size: number; readonly returns: ReadonlyMap<number, number> }
export type SchoolOption = { readonly publicId: string; readonly name: string }
export type ActivityPopulation = "students" | "teachers"

/** L'onglet « Activité » ; schoolId null : tous les établissements (la ligne all_schools). */
export interface ActivityReadPort {
  /** Journal du jour. */
  todayCounts(input: { day: CalendarDate; schoolId: number | null }): Promise<DayCounts>
  /** Cumul à la fin de l'heure hour ; null si le jour n'est pas agrégé. */
  countsAtHour(input: { day: CalendarDate; hour: number; schoolId: number | null }): Promise<DayCounts | null>
  /** Jours agrégés seulement, du plus ancien au plus récent. */
  dailyActives(input: {
    from: CalendarDate
    to: CalendarDate
    roles: readonly ActivityRole[]
    schoolId: number | null
  }): Promise<readonly DayActives[]>
  /** Premier jour agrégé. */
  firstRolledDay(): Promise<CalendarDate | null>
  /** Dernier jour agrégé. */
  rolledThrough(): Promise<CalendarDate | null>
  /** Établissements ayant eu un actif depuis since, triés par nom. */
  activeSchools(input: { since: CalendarDate }): Promise<readonly SchoolOption[]>
  /** null si l'identifiant public est inconnu ou mal formé. */
  schoolIdFor(input: { publicId: unknown }): Promise<number | null>
  /** Cohorte des inscrits du from au to. */
  cohortReturns(input: {
    population: ActivityPopulation
    from: CalendarDate
    to: CalendarDate
    schoolId: number | null
  }): Promise<CohortReturns>
}
