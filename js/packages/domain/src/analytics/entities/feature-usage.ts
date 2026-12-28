import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { Door } from "./door.ts"
import type { Feature } from "./feature.ts"
import type { FeatureVerdict } from "./feature-verdict.ts"

export type FeatureUsageSegment = "students" | "teachers"

/** users, base : comptes ; adoption, retention : pourcentages (une décimale) ; activeDays : jours d'usage par mois et par utilisateur. */
export type FeatureUsageRow = {
  readonly feature: Feature
  readonly users: number
  readonly base: number
  readonly adoption: number | null
  readonly activeDays: number | null
  readonly retention: number | null
  readonly verdict: FeatureVerdict | null
}

/** count : comptes ayant cliqué (0 sans clic, jamais null). */
export type FeatureUsageDoorInterest = { readonly door: Door; readonly count: number }

type FeatureUsageFields = {
  segment: FeatureUsageSegment
  from: CalendarDate
  to: CalendarDate
  rows: readonly FeatureUsageRow[]
  doors: readonly FeatureUsageDoorInterest[]
}

/** L'usage des fonctionnalités d'un segment sur 30 jours (bornes incluses) ; rows suit Feature.ALL, doors suit Door.ALL. */
export class FeatureUsage {
  readonly segment: FeatureUsageSegment
  readonly from: CalendarDate
  readonly to: CalendarDate
  readonly rows: readonly FeatureUsageRow[]
  readonly doors: readonly FeatureUsageDoorInterest[]

  constructor(fields: FeatureUsageFields) {
    this.segment = fields.segment
    this.from = fields.from
    this.to = fields.to
    this.rows = fields.rows
    this.doors = fields.doors
  }

  /** Comptes actifs du segment sur la période : le même dénominateur pour toutes les lignes. */
  get base(): number {
    const [first] = this.rows
    if (!first) throw new Error("usage des fonctionnalités sans ligne")
    return first.base
  }
}
