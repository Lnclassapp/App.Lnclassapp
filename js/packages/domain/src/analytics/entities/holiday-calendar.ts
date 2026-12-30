import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { SchoolWeek } from "./school-week.ts"

/** Entities::School::SchoolHoliday convient. */
export type HolidayPeriod = { readonly startsOn: CalendarDate; readonly endsOn: CalendarDate }

/** Les vacances scolaires saisies par l'équipe : une semaine est « de vacances » à partir de 3 jours ouvrés sur 5. */
export class HolidayCalendar {
  static readonly MIN_HOLIDAY_DAYS = 3
  readonly #periods: readonly HolidayPeriod[]

  constructor(periods: readonly HolidayPeriod[]) {
    this.#periods = periods
  }

  isHolidayWeek(week: SchoolWeek): boolean {
    return week.workingDays.filter((day) => this.isHoliday(day)).length >= HolidayCalendar.MIN_HOLIDAY_DAYS
  }

  isHoliday(day: CalendarDate): boolean {
    return this.#periods.some((period) => day >= period.startsOn && day <= period.endsOn)
  }
}
