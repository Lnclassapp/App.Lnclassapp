import { addDays, type CalendarDate } from "../../shared/calendar-date.ts"
import { Definitions } from "./definitions.ts"
import { SchoolWeek } from "./school-week.ts"

type AsOf = { asOf: SchoolWeek }

/** Une cohorte hebdomadaire d'inscription (son lundi, ses inscrits) et ses actifs par semaine suivante : { pas → nombre d'actifs }. */
export class CohortRetention {
  readonly monday: CalendarDate
  readonly size: number
  readonly actives: ReadonlyMap<number, number>

  constructor(fields: { monday: CalendarDate; size: number; actives: ReadonlyMap<number, number> }) {
    this.monday = fields.monday
    this.size = fields.size
    this.actives = fields.actives
  }

  /** Les cohortes de même semaine d'inscription de plusieurs segments, additionnées. */
  static combine(cohorts: readonly CohortRetention[]): CohortRetention[] {
    return [...Map.groupBy(cohorts, (cohort) => cohort.monday)]
      .map(([monday, sameWeek]) => {
        const actives = new Map<number, number>()
        for (const cohort of sameWeek) for (const [step, count] of cohort.actives) actives.set(step, (actives.get(step) ?? 0) + count)
        return new CohortRetention({ monday, size: sameWeek.reduce((sum, cohort) => sum + cohort.size, 0), actives })
      })
      .sort((a, b) => (a.monday < b.monday ? -1 : 1))
  }

  /** Le pas n est atteint quand sa semaine est celle de asOf (la semaine choisie) ou plus ancienne. */
  isReached(step: number, { asOf }: AsOf): boolean {
    return this.weekAt(step).monday <= asOf.monday
  }

  /** Pourcentage de la cohorte actif à ce pas ; null, jamais 0 %, si le pas n'est pas atteint ou la cohorte est vide. */
  rate(step: number, { asOf }: AsOf): number | null {
    return this.isReached(step, { asOf }) ? Definitions.rate(this.actives.get(step) ?? 0, this.size) : null
  }

  /** Le dernier pas est atteint, donc tous les précédents aussi. */
  isComplete(lastStep: number, { asOf }: AsOf): boolean {
    return this.isReached(lastStep, { asOf })
  }

  /** La semaine scolaire de ce pas (pour dire si c'était des vacances). */
  weekAt(step: number): SchoolWeek {
    return new SchoolWeek({ monday: addDays(this.monday, step * Definitions.DAYS_PER_WEEK) })
  }
}
