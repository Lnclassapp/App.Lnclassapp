import type { CalendarDate } from "../../shared/calendar-date.ts"
import { CockpitRules } from "./cockpit-rules.ts"
import type { HolidayCalendar } from "./holiday-calendar.ts"
import { SchoolWeek } from "./school-week.ts"

/** { lundi → élèves apprenants } */
export type WeeklySeries = ReadonlyMap<CalendarDate, number>

const PERCENT = 100

/** L'objectif de la North Star (+5 % sur la dernière semaine hors vacances) et la croissance moyenne sur 8 semaines. */
export class WeeklyGoal {
  static readonly GROWTH_WINDOW = 8
  /** En points de pourcentage entiers : le calcul reste exact, sans erreur de virgule flottante. */
  static readonly GOAL_PERCENT = PERCENT + Math.round(CockpitRules.WEEKLY_GROWTH_GOAL * PERCENT)

  readonly #series: WeeklySeries
  readonly #week: SchoolWeek
  readonly #calendar: HolidayCalendar

  constructor({ series, week, calendar }: { series: WeeklySeries; week: SchoolWeek; calendar: HolidayCalendar }) {
    this.#series = series
    this.#week = week
    this.#calendar = calendar
  }

  /** S-1 : la dernière semaine hors vacances avant la semaine choisie. */
  get previousWeek(): SchoolWeek | null {
    return this.#schoolWeeks.findLast((week) => week.monday < this.#week.monday) ?? null
  }

  get previousValue(): number | null {
    return this.previousWeek && (this.#series.get(this.previousWeek.monday) ?? null)
  }

  /** null avant 4 semaines mesurées (hors vacances, au moins un élève) ou sans base de comparaison. */
  get target(): number | null {
    const previous = this.previousValue ?? 0
    if (this.#measuredWeeks < CockpitRules.BASELINE_WEEKS || previous === 0) return null
    return Math.floor((previous * WeeklyGoal.GOAL_PERCENT + PERCENT - 1) / PERCENT)
  }

  /** Ce qu'il manque pour atteindre l'objectif, jamais négatif ; null sans objectif. */
  missing(value: number | null): number | null {
    const { target } = this
    return target === null ? null : Math.max(target - (value ?? 0), 0)
  }

  /** Moyenne des variations d'une semaine hors vacances à la suivante, sur les 8 dernières ; null sans paire mesurée. */
  get averageGrowth(): number | null {
    const values = this.#schoolWeeks
      .filter((week) => week.monday <= this.#week.monday)
      .slice(-WeeklyGoal.GROWTH_WINDOW)
      .map((week) => this.#value(week))
    const changes = values.slice(1).flatMap((after, index) => {
      const before = values[index] ?? 0
      return before > 0 && after > 0 ? [((after - before) * PERCENT) / before] : []
    })
    return changes.length > 0 ? changes.reduce((sum, change) => sum + change, 0) / changes.length : null
  }

  /** Les semaines de la série hors vacances, de la plus ancienne à la plus récente. */
  get #schoolWeeks(): SchoolWeek[] {
    return [...this.#series.keys()]
      .sort()
      .map((monday) => new SchoolWeek({ monday }))
      .filter((week) => !this.#calendar.isHolidayWeek(week))
  }

  get #measuredWeeks(): number {
    return this.#schoolWeeks.filter((week) => week.monday < this.#week.monday && this.#value(week) > 0).length
  }

  #value(week: SchoolWeek): number {
    return this.#series.get(week.monday) ?? 0
  }
}
