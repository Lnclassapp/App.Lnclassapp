import { addDays, type CalendarDate, startOfDay, toCalendarDate, weekday } from "../../shared/calendar-date.ts"
import { Offer } from "./offer.ts"

const FRIDAY = 5

/** Une semaine de commission, du vendredi 00:00 au jeudi 23:59 (Africa/Abidjan = UTC). */
export class CommissionWeek {
  readonly startsOn: CalendarDate

  constructor({ startsOn }: { startsOn: CalendarDate }) {
    this.startsOn = startsOn
  }

  /** La semaine qui contient l'instant donné. */
  static containing(time: Date): CommissionWeek {
    const date = toCalendarDate(time)
    return new CommissionWeek({ startsOn: addDays(date, -((weekday(date) - FRIDAY + 7) % 7)) })
  }

  /** La dernière semaine terminée : celle que l'équipe paie le vendredi. */
  static previous({ at }: { at: Date }): CommissionWeek {
    return new CommissionWeek({ startsOn: addDays(CommissionWeek.containing(at).startsOn, -7) })
  }

  /** Les `count` dernières semaines terminées, de la plus récente à la plus ancienne. */
  static recent(count: number, { at }: { at: Date }): CommissionWeek[] {
    const last = CommissionWeek.previous({ at }).startsOn
    return Array.from({ length: count }, (_, index) => new CommissionWeek({ startsOn: addDays(last, -7 * index) }))
  }

  get endsOn(): CalendarDate {
    return addDays(this.startsOn, 6)
  }

  get startsAt(): Date {
    return startOfDay(this.startsOn)
  }

  /** Borne exclue : le vendredi suivant à 00:00. */
  get endsAt(): Date {
    return startOfDay(addDays(this.startsOn, 7))
  }

  cover(time: Date): boolean {
    return time >= this.startsAt && time < this.endsAt
  }

  commissionXof(activations: number): number {
    return activations * Offer.RELAY_COMMISSION_XOF
  }
}
