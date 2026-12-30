import type { Door } from "@lnclass/domain/analytics/entities/door"
import type { Feature } from "@lnclass/domain/analytics/entities/feature"
import type { FeatureUsageSegment } from "@lnclass/domain/analytics/entities/feature-usage"
import type { FeatureVerdict } from "@lnclass/domain/analytics/entities/feature-verdict"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"
import { type CockpitFrameModel, CockpitQuery } from "./base.ts"

export type FeatureRowModel = {
  feature: Feature
  adoption: number | null
  activeDays: number | null
  retention: number | null
  verdict: FeatureVerdict | null
}
export type FeatureUsageModel = {
  /** Comptes actifs du segment ; 0 : pas de tableau. */
  base: number
  from: CalendarDate
  to: CalendarDate
  rows: FeatureRowModel[]
  doors: { door: Door; count: number }[]
}
export type FeaturesModel = CockpitFrameModel & { population: FeatureUsageSegment } & (
    | { failed: true }
    | { failed: false; usage: FeatureUsageModel }
  )

export const FeaturesQuery = CockpitQuery.extend({ population: z.string().optional() })
