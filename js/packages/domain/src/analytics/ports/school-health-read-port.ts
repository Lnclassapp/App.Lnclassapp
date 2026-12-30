import type { SchoolTrend } from "../entities/school-trend.ts"
import type { SchoolWeek } from "../entities/school-week.ts"

/** series : élèves apprenants de S-4 à S. */
export type SchoolHealth = {
  readonly schoolId: number
  readonly publicId: string
  readonly name: string
  readonly drena: string | null
  readonly series: readonly number[]
  readonly trend: SchoolTrend
  readonly teachersActive: number
  readonly teachersTotal: number
  readonly classesActive: number
  readonly classesTotal: number
}

/** La santé des établissements (onglet « Établissements » du Cockpit). */
export interface SchoolHealthReadPort {
  /** Établissements actifs entre S-4 et S, triés par risque : à risque, stable, en croissance ; la baisse la plus forte d'abord. */
  schools(input: { week: SchoolWeek }): Promise<readonly SchoolHealth[]>
}
