import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { Result } from "../../shared/result.ts"
import type { SchoolHoliday } from "../entities/school-holiday.ts"

/** Vacances scolaires du référentiel, saisies par l'équipe et lues par le Cockpit. */
export interface SchoolHolidayRepository {
  /** De la plus récente à la plus ancienne. */
  all(): Promise<SchoolHoliday[]>
  /** Périodes qui touchent l'intervalle [from, to] (bornes comprises), dans l'ordre du début. */
  between(input: { from: CalendarDate; to: CalendarDate }): Promise<SchoolHoliday[]>
  /** Rend la période avec son id. */
  add(input: { holiday: SchoolHoliday }): Promise<Result<SchoolHoliday>>
  /** Rend la période retirée. Refus : not_found. */
  remove(input: { publicId: string }): Promise<Result<SchoolHoliday>>
}
