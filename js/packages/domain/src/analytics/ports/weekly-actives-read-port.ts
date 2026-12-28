import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { SchoolWeek } from "../entities/school-week.ts"

type OneWeek = { week: SchoolWeek; schoolId?: number | null }

/** L'agrégat hebdomadaire des actifs ; un utilisateur actif dans plusieurs classes ne compte qu'une fois. schoolId null : tous. */
export interface WeeklyActivesReadPort {
  /** Élèves apprenants de la semaine (au moins un exercice terminé). */
  learners(input: OneWeek): Promise<number>
  /** Enseignants actifs de la semaine (CockpitRules.TEACHER_ACTIVITY). */
  teachers(input: OneWeek): Promise<number>
  /** { lundi → actifs }, une clé par semaine demandée. */
  series(input: { role: "student" | "teacher"; weeks: readonly SchoolWeek[] }): Promise<ReadonlyMap<CalendarDate, number>>
  /** Heure de fin du dernier cumul quotidien (le lendemain du dernier jour agrégé), ou null sans cumul. */
  rolledUpAt(): Promise<Date | null>
}
