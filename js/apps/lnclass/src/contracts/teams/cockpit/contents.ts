import type { ContentCoverage, ContentTotals, WeakExercise } from "@lnclass/domain/analytics/ports/content-stats-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"
import { type CockpitFrameModel, CockpitQuery } from "./base.ts"

export type ProgramLabelModel = { slug: string; name: string }
export type ContentsModel = CockpitFrameModel & {
  from: CalendarDate
  to: CalendarDate
  totals: ContentTotals
  /** Sur les 30 jours d'avant. */
  previousAbandonmentRate: number | null
  /** exerciseId : le public_id. */
  rows: readonly WeakExercise[]
  /** Lignes derrière « Voir plus (n) ». */
  remaining: number
  /** Le total, quand la liste dépliée s'arrête au plafond. */
  cappedTotal: number | null
  coverage: readonly ContentCoverage[]
  labels: { levels: ProgramLabelModel[]; materials: ProgramLabelModel[] }
}

export const ContentsQuery = CockpitQuery.extend({ more: z.string().optional() })
