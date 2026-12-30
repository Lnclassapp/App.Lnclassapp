import { randomUUID } from "node:crypto"
import { create, inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import type { RevisionContactsModel, RevisionReportModel } from "#contracts/teams/revision-reports.ts"
import reports from "#server/api/teams/revision-reports.routes.ts"
import { createCourse, createEssential } from "../../../catalog/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { createCampaign } from "../catalog/campaign-support.ts"

withDatabase()
beforeAll(() => testApp(reports))

const REPORT = "/api/teams/dashboard/fiches"
const CONTACTS = `${REPORT}/contacts`
const DAY = 86_400_000
const newCampaign = async () => {
  const essential = await createEssential(await createCourse())
  return { ...(await createCampaign(essential)), essential }
}
type Campaign = Awaited<ReturnType<typeof newCampaign>>
type Fact = { at?: number; visitor?: string; source: string; journey: string; publication?: string; placement?: string }
const event = (name: string, campaign: Campaign, { at = Date.now(), visitor = randomUUID(), journey, ...extra }: Fact) =>
  create("analytics_events", {
    name,
    occurred_at: new Date(at),
    occurred_on: new Date(at).toISOString().slice(0, 10),
    visitor_id: visitor,
    properties: { campaign_id: campaign.public_id, notion_id: campaign.essential.id, journey_id: journey, ...extra },
  })
const contact = (campaign: Campaign, phone: string, created_at = new Date()) =>
  create("revision_campaign_contacts", { revision_campaign_id: campaign.id, phone, created_at })
const phones = ({ contacts }: RevisionContactsModel) => contacts.map(({ phone }) => phone)

it.each([REPORT, CONTACTS])("%s : introuvable hors de l'équipe", async (path) => {
  await expectRights(`GET ${path as `/${string}`}`, { visitor: 401, student: 404, teacher: 404, school_admin: 404, team: 200 })
})

it(
  "la période et la source demandées sont retenues ; sans activité, le rapport est vide",
  inRollback(async () => {
    const team = await signInAs("team")
    const { json } = await team.get<RevisionReportModel>(`${REPORT}?period=7d&source=whatsapp`)
    expect(json).toMatchObject({ report: null, filters: { period: "7d", source: "whatsapp" } })
    const unknown = await team.get<RevisionReportModel>(`${REPORT}?period=2d&source=ailleurs&campaign=x&notion=y`)
    expect(unknown.json.filters).toMatchObject({ period: "30d", source: null, campaign: null, notion: null })
  }),
)

it(
  "un retour par WhatsApp compte une fois, seulement après une autre notion",
  inRollback(async () => {
    const visitor = randomUUID()
    const [prior, current] = [await newCampaign(), await newCampaign()]
    const recent = Date.now() - DAY
    const back = { visitor, source: "whatsapp", journey: "new" }
    await event("revision_sheet_opened", prior, { at: Date.now() - 10 * DAY, visitor, source: "facebook", journey: "old" })
    await event("visit_landed", current, { ...back, at: recent })
    await event("revision_sheet_opened", current, { ...back, at: recent + 1000 })
    for (const seconds of [10, 11]) await event("notion_practice_completed", current, { ...back, at: recent + seconds * 1000 })
    await event("whatsapp_group_clicked", current, { ...back, at: recent + 15_000, placement: "result" })
    await event("notion_practice_completed", current, { at: recent, source: "facebook", journey: "other" })

    const query = new URLSearchParams({ period: "7d", campaign: current.public_id, source: "whatsapp", notion: current.essential.slug })
    const { json, text } = await (await signInAs("team")).get<RevisionReportModel>(`${REPORT}?${query}`)
    expect(json.report).toMatchObject({
      metrics: { visit_landed: 1, notion_practice_completed: 2, revision_pdf_requested: 0 },
      clicks: { sheet: 0, result: 1, print: 0, unknown: 0 },
      whatsappReturns: 1,
    })
    expect(json.filters.campaigns).toContainEqual({ publicId: current.public_id, shortPath: current.short_path })
    expect(text).not.toMatch(/"id"/)
  }),
)

it(
  "filtre les visiteurs par publication, sans tenir compte d'une valeur mal formée",
  inRollback(async () => {
    const campaign = await newCampaign()
    for (const publication of ["video-1", "video-2"])
      await event("visit_landed", campaign, { source: "tiktok", journey: publication, publication })
    const team = await signInAs("team")
    const landed = async (query: string) => (await team.get<RevisionReportModel>(`${REPORT}?${query}`)).json.report?.metrics.visit_landed
    expect(await landed("publication=video-1")).toBe(1)
    expect(await landed("publication[]=video-2")).toBe(2)
  }),
)

it(
  "les numéros ne se lisent que dans le registre, qui n'est gardé dans aucun cache",
  inRollback(async () => {
    const campaign = await newCampaign()
    await contact(campaign, "0701020304")
    const team = await signInAs("team")
    expect((await team.get(REPORT)).text).not.toContain("0701020304")
    const { json, headers } = await team.get<RevisionContactsModel>(`${CONTACTS}?campaign=${campaign.public_id}`)
    expect(headers.get("Cache-Control")).toContain("no-store")
    expect(json.contacts).toEqual([{ phone: "0701020304", shortPath: campaign.short_path, createdAt: expect.any(String) }])
  }),
)

it(
  "le registre liste toutes les campagnes, le plus récent d'abord, et se filtre par notion sur l'année scolaire",
  inRollback(async () => {
    const [campaign, other] = [await newCampaign(), await newCampaign()]
    await contact(campaign, "0701020304", new Date(Date.now() - 1000))
    await contact(other, "0701020305")
    const team = await signInAs("team")
    expect(phones((await team.get<RevisionContactsModel>(CONTACTS)).json)).toEqual(["0701020305", "0701020304"])
    const { json } = await team.get<RevisionContactsModel>(`${CONTACTS}?period=year&notion=${campaign.essential.slug}`)
    expect(phones(json)).toEqual(["0701020304"])
  }),
)

it(
  "le registre va par pages de 24, et ramène une page trop grande à la dernière",
  inRollback(async () => {
    const campaign = await newCampaign()
    for (let count = 0; count < 25; count++) await contact(campaign, `07010203${String(count).padStart(2, "0")}`)
    const team = await signInAs("team")
    const read = async (page: string) => (await team.get<RevisionContactsModel>(`${CONTACTS}?page=${page}`)).json
    expect(await read("1")).toMatchObject({ page: 1, pages: 2, contacts: { length: 24 } })
    expect(await read("9")).toMatchObject({ page: 2, pages: 2, contacts: { length: 1 } })
  }),
)
