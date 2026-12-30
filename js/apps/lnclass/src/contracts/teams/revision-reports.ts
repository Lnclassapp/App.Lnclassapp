import type { Source } from "@lnclass/domain/analytics/entities/source"
import { z } from "zod"

export const REPORT_PERIODS = ["7d", "30d", "90d", "year"] as const
export type ReportPeriod = (typeof REPORT_PERIODS)[number]
export const REPORT_METRICS = [
  "visit_landed",
  "revision_sheet_opened",
  "notion_practice_started",
  "notion_practice_completed",
  "revision_contact_submitted",
  "revision_pdf_requested",
] as const
export type ReportMetric = (typeof REPORT_METRICS)[number]
export const REPORT_PLACEMENTS = ["sheet", "result", "print", "unknown"] as const
export type ReportPlacement = (typeof REPORT_PLACEMENTS)[number]

/** Une valeur inconnue ne filtre pas : elle ne refuse jamais la page. */
export const RevisionReportQueryParams = z.object({
  period: z.string().optional(),
  source: z.string().optional(),
  publication: z.string().optional(),
  campaign: z.string().optional(),
  notion: z.string().optional(),
  page: z.string().optional(),
})
/** Les filtres retenus, et les choix proposés. */
export type RevisionReportFilters = {
  period: ReportPeriod
  source: Source | null
  sources: Source[]
  publication: string | null
  /** Identifiant public. */
  campaign: string | null
  campaigns: { publicId: string; shortPath: string }[]
  notion: string | null
  notions: { slug: string; name: string }[]
}
export type RevisionReportModel = {
  filters: RevisionReportFilters
  /** null : aucune activité sur la période. */
  report: { metrics: Record<ReportMetric, number>; clicks: Record<ReportPlacement, number>; whatsappReturns: number } | null
}
export type RevisionContactsModel = {
  filters: RevisionReportFilters
  contacts: { phone: string; shortPath: string; createdAt: string }[]
  page: number
  pages: number
}
