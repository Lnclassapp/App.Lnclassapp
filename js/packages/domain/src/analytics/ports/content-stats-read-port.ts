import type { CalendarDate } from "../../shared/calendar-date.ts"

type Period = { from: CalendarDate; to: CalendarDate }

/** exerciseId : le public_id ; les taux vont de 0 à 100. */
export type WeakExercise = {
  readonly exerciseId: string
  readonly title: string
  readonly sessions: number
  readonly correctRate: number | null
  readonly abandonmentRate: number | null
  readonly lostSessions: number
}

/** exercisesDoneEnough : faits au moins 20 fois ; lessonsWithoutPractice : leçons publiées sans aucun exercice fait. */
export type ContentTotals = {
  readonly exercisesDoneEnough: number
  readonly abandonmentRate: number | null
  readonly lessonsWithoutPractice: number
}

/** level, material : slugs. */
export type ContentCoverage = { readonly level: string; readonly material: string; readonly done: number; readonly published: number }

/** L'onglet « Contenus » du Cockpit ; bornes incluses, jours d'Abidjan ; seuils dans ContentRules. */
export interface ContentStatsReadPort {
  /** Exercices à corriger, triés par séances perdues décroissantes ; total : toutes les lignes qui passent le seuil, avant limit. */
  weakExercises(input: Period & { limit: number }): Promise<{ readonly rows: readonly WeakExercise[]; readonly total: number }>
  totals(input: Period): Promise<ContentTotals>
  /** Leçons publiées d'un niveau et d'une matière, dont au moins un exercice a été fait ; une matière absente d'un niveau n'a pas de ligne. */
  coverage(input: Period): Promise<readonly ContentCoverage[]>
}
