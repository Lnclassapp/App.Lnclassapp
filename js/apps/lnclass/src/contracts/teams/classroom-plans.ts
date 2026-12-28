import { z } from "zod"
import { someField } from "./some-field.ts"

/** null : « non défini ». */
export type ClassroomPlanCounts = { public: number | null; private: number | null }
export type ClassroomPlanLineModel = {
  key: string
  /** « 6ème », « Tle D ». */
  name: string
  levelName: string
  levelSlug: string
  seriesName: string | null
  seriesSlug: string | null
  /** Un niveau du second cycle sans série : rien à régler. */
  unlinked: boolean
  counts: ClassroomPlanCounts
}
export type ClassroomPlanTotals = { first: number; both: number }
export type ClassroomPlanModel = {
  lines: ClassroomPlanLineModel[]
  totals: { public: ClassroomPlanTotals; private: ClassroomPlanTotals }
  undefinedCount: number
}
export type EditClassroomPlanLineModel = {
  name: string
  levelSlug: string
  seriesSlug: string | null
  values: { public_count: string | null; private_count: string | null }
}

export const ClassroomPlanLineBody = someField(z.object({ public_count: z.string().optional(), private_count: z.string().optional() }))
