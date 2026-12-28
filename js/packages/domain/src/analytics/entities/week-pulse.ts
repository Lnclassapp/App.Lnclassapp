import { addDays, type CalendarDate, daysBetween } from "../../shared/calendar-date.ts"
import { round } from "./rounding.ts"
import { SchoolWeek } from "./school-week.ts"

/** Bornes incluses. */
export type DayRange = { readonly from: CalendarDate; readonly to: CalendarDate }

/** Le pouls de l'accueil de l'équipe : du lundi à aujourd'hui, contre les mêmes jours une semaine plus tôt. */
export class WeekPulse {
  readonly today: CalendarDate

  constructor({ today }: { today: CalendarDate }) {
    this.today = today
  }

  get current(): DayRange {
    return { from: SchoolWeek.containing(this.today).monday, to: this.today }
  }

  get previous(): DayRange {
    const { from, to } = this.current
    return { from: addDays(from, -SchoolWeek.DAYS_IN_WEEK), to: addDays(to, -SchoolWeek.DAYS_IN_WEEK) }
  }

  /** Jours écoulés de la semaine, aujourd'hui compris (1 le lundi, 7 le dimanche). */
  get days(): number {
    return daysBetween(this.current.from, this.today) + 1
  }

  /** Variation en pourcentage entier ; null si S-1 est absente ou nulle (jamais un pourcentage de zéro). */
  change(currentValue: number | null, previousValue: number | null): number | null {
    if (previousValue === null || previousValue === 0) return null
    return round((((currentValue ?? 0) - previousValue) * 100) / previousValue)
  }
}
