import { db, sql } from "@lnclass/db"
import { Event } from "@lnclass/domain/analytics/entities/event"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { Sql } from "./sql.ts"

const EVENTS = ["visit_landed", ...Event.REVISION_EVENTS]
const PLACEMENTS = ["sheet", "result", "print", "unknown"] as const

export type RevisionMetric = { events: number; visitors: number }
export type RevisionReport = {
  metrics: Readonly<Record<string, RevisionMetric>>
  /** Clics par emplacement ; null : clic sans emplacement. */
  clicks: ReadonlyMap<string | null, number>
  whatsappReturns: number
}
export type RevisionReportInput = {
  from: CalendarDate
  to: CalendarDate
  source?: string | null
  campaignId?: string | null
  notionId?: number | null
  publication?: string | null
}

/** Le parcours invité lu dans le journal, et les visiteurs revenus après un lien WhatsApp. */
export class RevisionReportQuery {
  static readonly EVENTS = EVENTS
  static readonly PLACEMENTS = PLACEMENTS

  async call({
    from,
    to,
    source = null,
    campaignId = null,
    notionId = null,
    publication = null,
  }: RevisionReportInput): Promise<RevisionReport> {
    const filters = { source, campaign_id: campaignId, notion_id: notionId?.toString() ?? null, publication }
    const chosen = Object.entries(filters).flatMap(([key, value]) =>
      value === null ? [] : [sql`AND analytics_events.properties->>${sql.lit(key)} = ${value}`],
    )
    const rows = sql`
      analytics_events.name = ANY(${EVENTS}) AND analytics_events.occurred_on BETWEEN ${Sql.day(from)} AND ${Sql.day(to)}
      AND analytics_events.properties ? 'campaign_id' AND analytics_events.visitor_id IS NOT NULL
      ${chosen.length > 0 ? sql.join(chosen, sql` `) : sql``}`

    const { rows: groups } = await sql<{ name: string; placement: string | null; events: number; visitors: number }>`
      SELECT name, properties->>'placement' AS placement, COUNT(*) AS events, COUNT(DISTINCT visitor_id) AS visitors
      FROM analytics_events WHERE ${rows} GROUP BY name, properties->>'placement'`.execute(db())
    const { rows: returns } = await sql<{ count: number }>`
      SELECT COUNT(DISTINCT visitor_id) AS count FROM analytics_events
      WHERE ${rows} AND name = 'notion_practice_completed' AND properties->>'source' = 'whatsapp' AND EXISTS (
        SELECT 1 FROM analytics_events current_sheet
        JOIN analytics_events prior ON prior.visitor_id = current_sheet.visitor_id
        WHERE current_sheet.name = 'revision_sheet_opened'
          AND current_sheet.visitor_id = analytics_events.visitor_id
          AND current_sheet.properties->>'journey_id' = analytics_events.properties->>'journey_id'
          AND current_sheet.occurred_at <= analytics_events.occurred_at
          AND prior.name = 'revision_sheet_opened'
          AND prior.properties->>'notion_id' <> analytics_events.properties->>'notion_id'
          AND (prior.occurred_at, prior.id) < (current_sheet.occurred_at, current_sheet.id)
      )`.execute(db())

    const clicked = groups.filter((group) => group.name === "whatsapp_group_clicked")
    const measured = groups.filter((group) => group.name !== "whatsapp_group_clicked")
    return {
      metrics: Object.fromEntries(measured.map(({ name, events, visitors }) => [name, { events, visitors }])),
      clicks: new Map(clicked.map(({ placement, events }) => [placement, events])),
      whatsappReturns: returns[0]?.count ?? 0,
    }
  }
}
