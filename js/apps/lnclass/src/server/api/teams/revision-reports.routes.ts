import { Source } from "@lnclass/domain/analytics/entities/source"
import { ReportingPeriod } from "@lnclass/domain/school/entities/reporting-period"
import { addDays, type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import {
  REPORT_METRICS,
  REPORT_PERIODS,
  REPORT_PLACEMENTS,
  type ReportPeriod,
  type RevisionContactsModel,
  type RevisionReportFilters,
  type RevisionReportModel,
  RevisionReportQueryParams,
} from "#contracts/teams/revision-reports.ts"
import { readQuery } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { campaignCode } from "#server/http/growth.ts"
import { signedIn } from "#server/http/guards.ts"
import { type RevisionReport, RevisionReportQuery } from "#server/infrastructure/analytics/queries/revision-report-query.ts"
import {
  type CampaignChoice,
  type NotionChoice,
  RevisionContactsQuery,
} from "#server/infrastructure/catalog/queries/revision-contacts-query.ts"
import { teamOrNotFound } from "./cockpit/base.ts"

const DEFAULT_PERIOD: ReportPeriod = "30d"

type Filters = {
  from: CalendarDate
  to: CalendarDate
  campaign: CampaignChoice | null
  notion: NotionChoice | null
  askedPage: string | null
  model: RevisionReportFilters
}

/** Une valeur inconnue vaut l'absence de filtre, et la période par défaut. */
async function readFilters(c: AppContext): Promise<Filters> {
  const asked = readQuery(c, RevisionReportQueryParams)
  const period = REPORT_PERIODS.find((known) => known === asked.period) ?? DEFAULT_PERIOD
  const to = toCalendarDate(new Date())
  const from = period === "year" ? ReportingPeriod.schoolYearStart(to) : addDays(to, 1 - Number.parseInt(period, 10))
  const { campaigns, notions } = await new RevisionContactsQuery().choices()
  const campaign = campaigns.find(({ publicId }) => publicId === asked.campaign) ?? null
  const notion = notions.find(({ slug }) => slug === asked.notion) ?? null
  return {
    from,
    to,
    campaign,
    notion,
    askedPage: asked.page ?? null,
    model: {
      period,
      source: Source.ALL.find((known) => known === asked.source) ?? null,
      sources: [...Source.ALL],
      publication: campaignCode(asked.publication),
      campaign: campaign?.publicId ?? null,
      campaigns: campaigns.map(({ publicId, shortPath }) => ({ publicId, shortPath })),
      notion: notion?.slug ?? null,
      notions: notions.map(({ slug, name }) => ({ slug, name })),
    },
  }
}

/** Un entraînement se compte en tentatives, tout le reste en visiteurs. */
function reportModel({ metrics, clicks, whatsappReturns }: RevisionReport): RevisionReportModel["report"] {
  if (Object.keys(metrics).length === 0 && clicks.size === 0) return null
  const count = (name: string): number => metrics[name]?.[name.startsWith("notion_practice") ? "events" : "visitors"] ?? 0
  return {
    metrics: valuesFor(REPORT_METRICS, count),
    clicks: valuesFor(REPORT_PLACEMENTS, (placement) => clicks.get(placement) ?? 0),
    whatsappReturns,
  }
}
const valuesFor = <K extends string>(names: readonly K[], value: (name: K) => number): Record<K, number> =>
  Object.fromEntries(names.map((name) => [name, value(name)])) as Record<K, number>

export default (router: Router): void => {
  router.get("/api/teams/dashboard/fiches", signedIn(), teamOrNotFound, async (c) => {
    const { from, to, campaign, notion, model } = await readFilters(c)
    const { source, publication } = model
    const given = { from, to, source, publication, campaignId: campaign?.publicId ?? null, notionId: notion?.id ?? null }
    const report = await new RevisionReportQuery().call(given)
    return c.json<RevisionReportModel>({ filters: model, report: reportModel(report) })
  })

  /** Les numéros ne se lisent qu'ici, et cette page ne reste dans aucun cache. */
  router.get("/api/teams/dashboard/fiches/contacts", signedIn(), teamOrNotFound, async (c) => {
    const { from, to, campaign, notion, askedPage, model } = await readFilters(c)
    const given = { from, to, campaignId: campaign?.id ?? null, notionId: notion?.id ?? null, page: askedPage }
    const { rows, page, pages } = await new RevisionContactsQuery().page(given)
    c.header("Cache-Control", "no-store")
    return c.json<RevisionContactsModel>({
      filters: model,
      contacts: rows.map(({ phone, shortPath, createdAt }) => ({ phone, shortPath, createdAt: createdAt.toISOString() })),
      page,
      pages,
    })
  })
}
