import { describe, expect, it } from "vitest"
import type { EditRevisionCampaignModel } from "#contracts/teams/revision-campaigns.ts"
import type { RevisionReportFilters } from "#contracts/teams/revision-reports.ts"
import { EditRevisionCampaign } from "#web/screens/teams/revision-campaigns/edit.tsx"
import { RevisionCampaigns } from "#web/screens/teams/revision-campaigns/index.tsx"
import { NewRevisionCampaign } from "#web/screens/teams/revision-campaigns/new.tsx"
import { RevisionContacts } from "#web/screens/teams/revision-reports/contacts.tsx"
import { RevisionReport } from "#web/screens/teams/revision-reports/show.tsx"
import { page, user } from "../public-support.tsx"

const INVITE = "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQr1234"
const inTeam = (screen: Parameters<typeof page>[0]) => page(screen, { user: user("team") })
const shown = {
  publicId: "c1",
  shortPath: "r1",
  status: "active" as const,
  notionName: "Les fractions",
  courseName: "Nombres",
  levelName: "3ème",
}
const edited: EditRevisionCampaignModel = {
  ...shown,
  host: "lnclass.test",
  url: "https://lnclass.test/r1",
  isPathEditable: false,
  destinationUrl: INVITE,
}

describe("les campagnes de l'équipe", () => {
  it("la liste montre l'adresse courte, la notion et l'état", async () => {
    const gone = { ...shown, publicId: "c2", shortPath: "r2", status: "closed" as const, notionName: null }
    const list = await inTeam(<RevisionCampaigns host="lnclass.test" campaigns={[shown, gone]} />)
    expect(list.texts("#revision_campaigns li")).toEqual([
      "lnclass.test/r13ème · Nombres · Les fractionsPubliée",
      "lnclass.test/r2Notion suppriméeFermée",
    ])
    expect(list.attributes("#revision_campaigns li", "id")).toEqual(["revision_campaign_c1", "revision_campaign_c2"])
    expect(list.attributes("#revision_campaigns a", "href")[0]).toBe("/teams/revision-campaigns/c1/edit")
    expect(list.count("a[href='/teams/revision-campaigns/new']")).toBe(1)
  })

  it("une liste vide le dit", async () => {
    const list = await inTeam(<RevisionCampaigns host="lnclass.test" campaigns={[]} />)
    expect(list.count("#revision_campaigns")).toBe(0)
    expect(list.texts("#revision_campaigns_empty")[0]).toContain("Aucune campagne pour l'instant")
  })

  it("la création propose l'adresse automatique et les notions par groupe", async () => {
    const groups = [{ label: "3ème · Mathématiques", options: [["Les fractions", "les-fractions"]] as [string, string][] }]
    const form = await inTeam(<NewRevisionCampaign host="lnclass.test" nextShortPath="r2" notionGroups={groups} />)
    const path = "input[name='revision_campaign[short_path]']"
    expect(["id", "placeholder", "maxlength"].map((name) => form.attributes(path, name)[0])).toEqual([
      "revision_campaign_short_path",
      "r2",
      "40",
    ])
    expect(form.texts("#revision_campaign_short_path_hint")[0]).toContain("prendre r2")
    expect(form.texts("select[name='revision_campaign[notion]'] optgroup option")).toEqual(["Les fractions"])
    expect(form.count("input[name='revision_campaign[whatsapp_url]'][type=url][required]")).toBe(1)
    expect(form.count("#revision_campaign_notion_hint")).toBe(0)
    const none = await inTeam(<NewRevisionCampaign host="lnclass.test" nextShortPath="r1" notionGroups={[]} />)
    expect(none.texts("#revision_campaign_notion_hint")).toEqual(["Aucune notion publiée pour l'instant."])
  })

  it("publiée : l'adresse est figée et se copie, le groupe actif se remplace, la campagne se ferme", async () => {
    const screen = await inTeam(<EditRevisionCampaign {...edited} />)
    expect(screen.texts("#revision_campaign_short_address h2, #revision_campaign_whatsapp h2")).toEqual([
      "Adresse courte de la fiche",
      "Lien d'invitation WhatsApp",
    ])
    expect(screen.count("input[name='revision_campaign[short_path]']")).toBe(0)
    expect(screen.texts("#revision_campaign_short_address p")[0]).toBe("lnclass.test/r1")
    expect(screen.count("#revision_campaign_short_path_error")).toBe(0)
    expect(screen.texts("#revision_campaign_whatsapp")[0]).toContain(INVITE)
    expect(screen.attributes("#revision_campaign_whatsapp form, #revision_campaign_publication form", "action")).toEqual([
      "/teams/revision-campaigns/c1/whatsapp",
      "/teams/revision-campaigns/c1/close",
    ])
  })

  it.each([
    ["draft", true, "Publier la campagne"],
    ["closed", false, "Rouvrir la campagne"],
  ] as const)("%s : l'adresse se change (%s), puis « %s »", async (status, isPathEditable, label) => {
    const screen = await inTeam(<EditRevisionCampaign {...edited} status={status} isPathEditable={isPathEditable} />)
    expect(screen.attributes("input[name='revision_campaign[short_path]']", "value")).toEqual(isPathEditable ? ["r1"] : [])
    expect(screen.texts("#revision_campaign_publication button")).toEqual([label])
    expect(screen.attributes("#revision_campaign_publication form", "action")).toEqual(["/teams/revision-campaigns/c1/publish"])
  })

  it("sans notion, le titre le dit et rien ne la précise", async () => {
    const screen = await inTeam(<EditRevisionCampaign {...edited} notionName={null} courseName={null} levelName={null} />)
    expect(screen.texts("main h1")).toEqual(["Notion supprimée"])
    expect(screen.count("h1 + p")).toBe(0)
  })
})

describe("le rapport des fiches invitées", () => {
  const filters: RevisionReportFilters = {
    period: "7d",
    source: "whatsapp",
    sources: ["facebook", "whatsapp"],
    publication: "video-1",
    campaign: "c1",
    campaigns: [{ publicId: "c1", shortPath: "r1" }],
    notion: null,
    notions: [{ slug: "les-fractions", name: "Les fractions" }],
  }
  const metrics = {
    visit_landed: 4,
    revision_sheet_opened: 3,
    notion_practice_started: 2,
    notion_practice_completed: 2,
    revision_contact_submitted: 1,
    revision_pdf_requested: 0,
  }

  it("montre les six mesures, les quatre emplacements et les retours, avec les filtres retenus", async () => {
    const report = { metrics, clicks: { sheet: 0, result: 1, print: 0, unknown: 0 }, whatsappReturns: 5 }
    const screen = await inTeam(<RevisionReport filters={filters} report={report} />)
    expect(screen.texts("[data-metric]")).toEqual(["4", "3", "2", "2", "1", "0"])
    expect(screen.texts("[data-placement]")).toEqual(["0", "1", "0", "0"])
    expect(screen.texts("#revision-whatsapp-returns")).toEqual(["5"])
    expect(screen.texts("#revision-report form label")).toEqual(["Période", "Source", "Campagne", "Notion", "Publication (utm_content)"])
    expect(screen.texts("option[selected]")).toEqual(["7 jours", "WhatsApp", "r1", "Toutes les notions"])
    expect(screen.attributes("#publication", "value")).toEqual(["video-1"])
    expect(screen.links("#revision-report > div a, #revision-report > a")).toEqual([
      ["Voir les contacts", "/teams/dashboard/fiches/contacts?campaign=c1&period=7d"],
      ["Retour au tableau de bord", "/teams/dashboard?period=7d"],
    ])
  })

  it("sans activité, le dit", async () => {
    const screen = await inTeam(<RevisionReport filters={filters} report={null} />)
    expect(screen.texts("#revision-report-empty")[0]).toContain("Aucune activité invitée sur cette période")
    expect(screen.count("dl")).toBe(0)
  })

  it("le registre donne chaque numéro à appeler, sans source ni publication", async () => {
    const contacts = [{ phone: "0701020304", shortPath: "r1", createdAt: "2026-12-01T09:05:00.000Z" }]
    const screen = await inTeam(<RevisionContacts filters={filters} contacts={contacts} page={1} pages={2} />)
    expect(screen.links("#revision-contacts a")).toEqual([["0701020304", "tel:+2250701020304"]])
    expect(screen.texts("#revision-contacts span")[0]).toMatch(/^r1 · .*09/)
    expect(screen.count("select")).toBe(3)
    expect(screen.count("#publication")).toBe(0)
    expect(screen.count("a[rel=next]")).toBe(1)
    expect(screen.links("section > a")).toEqual([["Retour au rapport", "/teams/dashboard/fiches?campaign=c1&period=7d"]])
    const empty = await inTeam(<RevisionContacts filters={filters} contacts={[]} page={1} pages={1} />)
    expect(empty.html).toContain("Aucune demande enregistrée")
  })
})
