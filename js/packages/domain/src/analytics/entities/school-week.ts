import { addDays, type CalendarDate, weekday } from "../../shared/calendar-date.ts"
import { parseIsoDate } from "./iso-date.ts"

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."] as const
const DAYS_IN_WEEK = 7
const WORKING_DAYS = 5

/** La semaine scolaire du Cockpit, identifiée par son lundi (lundi 0 h à dimanche 24 h, heure d'Abidjan). */
export class SchoolWeek {
  static readonly MONTHS = MONTHS
  static readonly DAYS_IN_WEEK = DAYS_IN_WEEK
  static readonly WORKING_DAYS = WORKING_DAYS

  readonly monday: CalendarDate

  constructor({ monday }: { monday: CalendarDate }) {
    this.monday = monday
  }

  static containing(date: CalendarDate): SchoolWeek {
    return new SchoolWeek({ monday: addDays(date, -((weekday(date) + 6) % DAYS_IN_WEEK)) })
  }

  /** La dernière semaine terminée à today : jamais celle qui contient today. */
  static lastClosed(today: CalendarDate): SchoolWeek {
    return SchoolWeek.containing(today).previous
  }

  /** Les count dernières semaines closes, de la plus ancienne à la plus récente. */
  static recent(count: number, { today }: { today: CalendarDate }): SchoolWeek[] {
    const last = SchoolWeek.lastClosed(today)
    return Array.from({ length: count }, (_, index) => last.shift(index - count + 1))
  }

  /** L'écriture ISO d'un lundi, parmi les 12 dernières semaines closes ; tout le reste vaut la dernière close. */
  static fromParam(value: unknown, { today }: { today: CalendarDate }): SchoolWeek {
    const date = parseIsoDate(value)
    return SchoolWeek.recent(12, { today }).find((week) => week.monday === date) ?? SchoolWeek.lastClosed(today)
  }

  get previous(): SchoolWeek {
    return this.shift(-1)
  }

  shift(weeks: number): SchoolWeek {
    return new SchoolWeek({ monday: addDays(this.monday, weeks * DAYS_IN_WEEK) })
  }

  get sunday(): CalendarDate {
    return addDays(this.monday, DAYS_IN_WEEK - 1)
  }

  get days(): CalendarDate[] {
    return Array.from({ length: DAYS_IN_WEEK }, (_, index) => addDays(this.monday, index))
  }

  /** Lundi à vendredi. */
  get workingDays(): CalendarDate[] {
    return this.days.slice(0, WORKING_DAYS)
  }

  toParam(): string {
    return this.monday
  }

  /** « Semaine du 30 nov. » */
  get label(): string {
    return `Semaine du ${Number(this.monday.slice(8))} ${MONTHS[Number(this.monday.slice(5, 7)) - 1]}`
  }
}
