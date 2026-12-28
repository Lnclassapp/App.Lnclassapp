import type { CohortRetention } from "../entities/cohort-retention.ts"
import type { SchoolWeek } from "../entities/school-week.ts"

const POPULATIONS = ["students", "teachers"] as const
const SPLITS = ["all", "level", "source", "school"] as const
export type RetentionPopulation = (typeof POPULATIONS)[number]
export type RetentionSplit = (typeof SPLITS)[number]

/** La rétention par cohorte hebdomadaire d'inscription (onglet « Rétention »). */
export interface RetentionReadPort {
  /**
   * Les 8 dernières cohortes jusqu'à la semaine asOf, par segment (null pour « all » ou « non renseigné »), les plus anciennes
   * d'abord, une cohorte vide absente ; vide sans inscrit. Actif : une ligne de l'agrégat hebdomadaire.
   */
  cohorts(input: {
    population: RetentionPopulation
    asOf: SchoolWeek
    split?: RetentionSplit
  }): Promise<ReadonlyMap<string | null, readonly CohortRetention[]>>
}

export const RetentionReadPort = {
  POPULATIONS,
  SPLITS,
  /** Cohortes d'inscription lues. */
  COHORTS: 8,
  /** Semaines suivantes lues (S+1 à S+6). */
  STEPS: 6,
} as const
