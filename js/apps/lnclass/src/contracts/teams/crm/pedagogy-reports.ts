import type { ReportGap, ReportSubject } from "@lnclass/domain/crm/entities/pedagogy-report-prompt"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { GenerationOf } from "./generations.ts"

export type PedagogyFigures = {
  activeStudentsCount: number
  assignmentsCount: number
  /** De 0 à 100 ; null quand rien ne permet de les calculer. */
  submissionRate: number | null
  averagePercent: number | null
}
/** GET /teams/pedagogy-reports/:public_id */
export type PedagogyReportModel = {
  schoolPublicId: string
  schoolName: string
  drenaName: string
  preparedOn: CalendarDate
  generation: GenerationOf<"pedagogy_report">
  /** null : l'école n'a plus d'activité sur la période. */
  report: { figures: PedagogyFigures; subjects: readonly ReportSubject[]; gaps: readonly ReportGap[] } | null
}

/**
 * POST /teams/schools/:school_public_id/pedagogy-reports. La fiche de l'école suit `redirect` ; « Réessayer », dans le rapport,
 * montre `generation` sur place.
 */
export type PedagogyReportReply = { redirect: string; generation: GenerationOf<"pedagogy_report"> } | { noActivity: true }
