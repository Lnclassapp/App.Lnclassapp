import type { LeverMove } from "./lever-movement.ts"
import type { SchoolWeek } from "./school-week.ts"
import type { WeeklyGoal, WeeklySeries } from "./weekly-goal.ts"

export type CockpitLever = { readonly value: number | null; readonly previous: number | null }
export type CockpitLevers = {
  readonly activated: CockpitLever & { readonly share: number | null }
  readonly retention: CockpitLever
  readonly teachers: CockpitLever
  readonly classes: CockpitLever
}

/** La semaine du Cockpit prête à afficher ; learners vaut null (jamais 0) pour une semaine sans exercice terminé. */
export type CockpitSummary = {
  readonly week: SchoolWeek
  readonly learners: number | null
  readonly previousLearners: number | null
  readonly series: WeeklySeries
  readonly goal: WeeklyGoal
  readonly growth: number | null
  readonly levers: CockpitLevers
  readonly movements: readonly LeverMove[]
  readonly sources: readonly { readonly source: string; readonly count: number }[]
  readonly cardsActivated: number
}
