import { create } from "@lnclass/db/testing"
import { expect } from "vitest"
import { RevisionReportQuery } from "#server/infrastructure/analytics/queries/revision-report-query.ts"
import { check, onTestDatabase } from "./support.ts"

onTestDatabase()

const RECENT = new Date("2026-12-08T10:00:00Z")
const PERIOD = { from: "2026-12-03", to: "2026-12-09" }
const query = new RevisionReportQuery()

type Given = { at?: Date; visitor?: string; campaign?: string; notion?: number; [property: string]: unknown }
const event = (name: string, { at = RECENT, visitor = crypto.randomUUID(), campaign = "c1", notion = 1, ...extra }: Given) =>
  create("analytics_events", {
    name,
    occurred_at: at,
    occurred_on: at.toISOString().slice(0, 10),
    visitor_id: visitor,
    properties: JSON.stringify({ campaign_id: campaign, notion_id: notion, ...extra }),
  })
const seconds = (count: number) => new Date(RECENT.getTime() + count * 1000)

check("un retour par WhatsApp compte une fois, seulement après une autre notion ; les filtres écartent le reste", async () => {
  const visitor = crypto.randomUUID()
  const now = { visitor, campaign: "c2", notion: 2, source: "whatsapp", journey_id: "new" }
  await event("revision_sheet_opened", { at: seconds(-9 * 86_400), visitor, source: "facebook", journey_id: "old" })
  await event("visit_landed", now)
  await event("revision_sheet_opened", { ...now, at: seconds(1) })
  for (const at of [seconds(10), seconds(11)]) await event("notion_practice_completed", { ...now, at })
  await event("whatsapp_group_clicked", { ...now, at: seconds(15), placement: "result" })
  await event("notion_practice_completed", { campaign: "c2", notion: 2, source: "facebook", journey_id: "other" })
  const report = await query.call({ ...PERIOD, campaignId: "c2", source: "whatsapp", notionId: 2 })
  expect(report.metrics).toEqual({
    visit_landed: { events: 1, visitors: 1 },
    revision_sheet_opened: { events: 1, visitors: 1 },
    notion_practice_completed: { events: 2, visitors: 1 },
  })
  expect([[...report.clicks], report.whatsappReturns]).toEqual([[["result", 1]], 1])
})

check("sans autre notion avant, un entraînement venu de WhatsApp n'est pas un retour", async () => {
  const visit = { visitor: crypto.randomUUID(), source: "whatsapp", journey_id: "new" }
  await event("revision_sheet_opened", { ...visit, at: seconds(-60) })
  await event("revision_sheet_opened", visit)
  await event("notion_practice_completed", { ...visit, at: seconds(10) })
  expect((await query.call(PERIOD)).whatsappReturns).toBe(0)
})

check("la publication filtre les visites ; sans filtre, toutes comptent", async () => {
  for (const publication of ["video-1", "video-2"]) await event("visit_landed", { source: "tiktok", publication })
  const visits = async (publication: string | null) => (await query.call({ ...PERIOD, publication })).metrics.visit_landed?.events
  expect([await visits("video-1"), await visits(null)]).toEqual([1, 2])
})
