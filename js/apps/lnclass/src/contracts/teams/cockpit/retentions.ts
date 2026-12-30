import type { RetentionPopulation, RetentionSplit } from "@lnclass/domain/analytics/ports/retention-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"
import { type CockpitFrameModel, CockpitQuery } from "./base.ts"

/** Un taux, une semaine de vacances, ou null : la cohorte n'y est pas encore arrivée. */
export type RetentionCell = number | "holiday" | null
/** cells : de S+1 à S+6. */
export type CohortModel = { monday: CalendarDate; size: number; cells: RetentionCell[] }

export type RetentionsModel = CockpitFrameModel & {
  population: RetentionPopulation
  split: RetentionSplit
  /** name : null sans découpe, ou « Non renseigné ». */
  segments: { name: string | null; cohorts: CohortModel[] }[]
  hiddenSegments: number
  /** La dernière cohorte complète et ses taux de S+1 à S+6. */
  curve: { monday: CalendarDate; rates: number[] } | null
}

export const RetentionsQuery = CockpitQuery.extend({ population: z.string().optional(), split: z.string().optional() })
