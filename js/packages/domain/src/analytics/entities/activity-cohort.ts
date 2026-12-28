import { addDays, type CalendarDate, daysBetween } from "../../shared/calendar-date.ts"
import { ActivityRules } from "./activity-rules.ts"
import { parseIsoDate } from "./iso-date.ts"

const DEFAULT_DAYS = 7
const DEFAULT_LAG = 30

/** La cohorte de rétention de l'onglet « Activité » (inscrits du … au …), 31 jours au plus. */
export class ActivityCohort {
  static readonly DEFAULT_DAYS = DEFAULT_DAYS
  static readonly DEFAULT_LAG = DEFAULT_LAG

  readonly from: CalendarDate
  readonly to: CalendarDate
  readonly isDefaulted: boolean

  /** Défaut : 7 jours finissant 30 jours avant le dernier jour agrégé (hier si aucun jour n'est agrégé). */
  static fromParams(input: { from: unknown; to: unknown; today: CalendarDate; rolledThrough: CalendarDate | null }): ActivityCohort {
    const { today, rolledThrough } = input
    let start = parseIsoDate(input.from)
    let stop = parseIsoDate(input.to)
    if (start && stop && start <= today && stop <= today) {
      if (start > stop) [start, stop] = [stop, start]
      if (daysBetween(start, stop) + 1 > ActivityRules.MAX_COHORT_DAYS) start = addDays(stop, 1 - ActivityRules.MAX_COHORT_DAYS)
      return new ActivityCohort({ from: start, to: stop, defaulted: false })
    }
    const to = addDays(rolledThrough ?? addDays(today, -1), -DEFAULT_LAG)
    return new ActivityCohort({ from: addDays(to, 1 - DEFAULT_DAYS), to, defaulted: true })
  }

  constructor(fields: { from: CalendarDate; to: CalendarDate; defaulted: boolean }) {
    this.from = fields.from
    this.to = fields.to
    this.isDefaulted = fields.defaulted
  }

  /** J+n est atteint quand le dernier inscrit de la cohorte a eu ses n jours, sur des jours agrégés. */
  isReached(step: number, { rolledThrough }: { rolledThrough: CalendarDate | null }): boolean {
    return rolledThrough !== null && addDays(this.to, step) <= rolledThrough
  }
}
