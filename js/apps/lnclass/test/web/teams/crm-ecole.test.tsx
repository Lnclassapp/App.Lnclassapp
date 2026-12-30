// @vitest-environment happy-dom
import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ContactRow } from "#contracts/teams/crm/contacts.ts"
import type { InteractionRow, InteractionsModel } from "#contracts/teams/crm/interactions.ts"
import type { PedagogyReportModel } from "#contracts/teams/crm/pedagogy-reports.ts"
import type { StageModel } from "#contracts/teams/crm/stages.ts"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { SchoolCrm, SchoolCrmPage } from "#web/screens/teams/crm/accounts/show.tsx"
import { AssistantsCard } from "#web/screens/teams/crm/assistants/card.tsx"
import { ArchiveContact } from "#web/screens/teams/crm/contacts/archive.tsx"
import { Contacts } from "#web/screens/teams/crm/contacts/index.tsx"
import { NewContact } from "#web/screens/teams/crm/contacts/new.tsx"
import { Journal } from "#web/screens/teams/crm/interactions/index.tsx"
import { NewInteraction } from "#web/screens/teams/crm/interactions/new.tsx"
import { OwnerForm } from "#web/screens/teams/crm/owners/form.tsx"
import { PedagogyReport } from "#web/screens/teams/crm/pedagogy-reports/show.tsx"
import { StageCard } from "#web/screens/teams/crm/stages/show.tsx"
import { UsageCard } from "#web/screens/teams/crm/usages/show.tsx"
import { part, render, tag, text } from "../shared/render.tsx"

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
const reload = () => {}
const count = (html: string, pattern: string): number => html.split(pattern).length - 1

const members = [
  { publicId: "awa", name: "Awa Koné" },
  { publicId: "yao", name: "Yao Kouassi" },
]
const stage: StageModel = {
  schoolPublicId: "lycee",
  stage: "prospect",
  ownerName: null,
  ownerUnavailable: false,
  members,
  values: { stage: "prospect", lost_reason: null, owner_public_id: "" },
}
const kouassi: ContactRow = {
  publicId: "c1",
  fullName: "Mme Kouassi",
  position: "director",
  phone: "0701020304",
  note: "Joignable <b>le matin</b>",
}
const exchange = (given: Partial<InteractionRow> = {}): InteractionRow => ({
  kind: "call",
  outcome: "positive",
  isDictated: false,
  authorName: "Awa Koné",
  occurredAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
  contactName: null,
  nextStep: null,
  note: null,
  ...given,
})
const report: PedagogyReportModel = {
  schoolPublicId: "lycee",
  schoolName: "Lycée Classique",
  drenaName: "Abidjan 1",
  preparedOn: "2026-11-18",
  generation: {
    publicId: "gen1",
    kind: "pedagogy_report",
    status: "done",
    errorCode: null,
    retryHref: "/teams/schools/lycee/pedagogy-reports",
    ready: { lines: ["<b>Bon</b> début", "Les fractions inquiètent"] },
  },
  report: {
    figures: { activeStudentsCount: 2, assignmentsCount: 1, submissionRate: 50, averagePercent: null },
    subjects: [{ name: "Mathématiques", category: "science", averagePercent: 80, sessionsCount: 1 }],
    gaps: [{ name: "Les fractions", courseName: "Maths Tle", studentsCount: 1 }],
  },
}

describe("le bloc « Suivi »", () => {
  it("six morceaux chargés après la page ; à droite d'abord, l'historique ensuite", () => {
    const html = render(<SchoolCrm schoolPublicId="lycee" />)
    expect([...html.matchAll(/id="school_crm_(\w+)"/g)].map(([, name]) => name)).toEqual([
      "title",
      "stage",
      "assistants",
      "follow_ups",
      "contacts",
      "usage",
      "journal",
    ])
    expect(text(part(html, "school_crm_title", "h2"))).toBe("Suivi")
    expect(render(<SchoolCrmPage schoolPublicId="lycee" />)).toContain('id="school_crm_stage"')
    // Des cadres en ligne en Rails : les cartes se touchent.
    expect([...html.matchAll(/class="(min-w-0 [^"]*)"/g)].map(([, name]) => name?.includes("space-y-"))).toEqual([false, false])
  })

  it("seul à son adresse, il n'allume aucune entrée du menu", () => {
    const html = render(<SchoolCrmPage schoolPublicId="lycee" />, "/teams/schools/lycee/follow-up")
    expect(html).toContain('href="/teams/schools"')
    expect(html).not.toContain('aria-current="page"')
  })
})

describe("« Étape et responsable »", () => {
  const block = (given: Partial<StageModel> = {}) => render(<StageCard {...stage} {...given} reload={reload} />)

  it("jamais suivie : Prospect, aucun responsable, les deux fenêtres fermées", () => {
    const html = block()
    expect(html).toContain("Prospect")
    expect(html).toContain("Aucun</span>")
    expect(html).not.toContain("Pourquoi cette étape est calculée")
    for (const id of ["crm-stage-modal", "crm-owner-modal"]) expect(tag(html, `id="${id}"`)).not.toContain("open")
    expect(tag(html, 'id="crm-stage-form"')).toContain('action="/teams/schools/lycee/stage"')
    expect(tag(html, 'id="crm-owner-form"')).toContain('action="/teams/schools/lycee/owner"')
  })

  it("on ne saisit que les quatre jugements de l'équipe", () => {
    const html = part(block({ values: { ...stage.values, stage: "demo_done" } }), "crm-stage-form", "form")
    expect([...html.matchAll(/type="radio"[^>]*value="(\w+)"|value="(\w+)"[^>]*type="radio"/g)].map((m) => m[1] ?? m[2])).toEqual([
      "prospect",
      "demo_done",
      "subscribed",
      "lost",
    ])
    expect(tag(html, 'value="demo_done"')).toContain("checked")
    expect(html).toContain("Choisir un motif")
    expect(count(html, "<option")).toBe(8)
  })

  it("une étape calculée s'explique ; perdue montre son motif ; un responsable parti est signalé, sans nom", () => {
    expect(block({ stage: "registered" })).toContain("Étape calculée d'après l'usage réel")
    const lost = block({ stage: "lost", values: { ...stage.values, stage: "lost", lost_reason: "price" } })
    expect(lost).toContain("Motif : Prix")
    expect(block({ stage: "active", values: { ...stage.values, stage: "lost", lost_reason: "price" } })).not.toContain("Motif : Prix")
    expect(block({ ownerName: "Awa Koné" })).toContain('<span class="font-medium">Awa Koné</span>')
    expect(block({ ownerUnavailable: true })).toContain("Responsable indisponible")
  })

  it("la personne connectée est proposée la première, « Aucun » en dernier", () => {
    const user = { name: "Yao", role: "team" as const, detail: null, avatarUrl: null, publicId: "yao", about: null }
    const html = render(
      <ShellContext value={{ shell: { ...EMPTY_SHELL, user }, theme: null, path: "/" }}>
        <OwnerForm schoolPublicId="lycee" members={members} values={{ ...stage.values, owner_public_id: "awa" }} />
      </ShellContext>,
    )
    expect([...html.matchAll(/<option[^>]*>([^<]*)/g)].map(([, name]) => name)).toEqual(["Moi (Yao Kouassi)", "Awa Koné", "Aucun"])
    expect(tag(html, 'value="awa"')).toContain("selected")
  })
})

it("l'usage : jamais, aujourd'hui, ou depuis combien de jours", () => {
  const shown = (daysSinceActivity: number | null) =>
    render(<UsageCard accountsCount={4} activeStudentsCount={2} daysSinceActivity={daysSinceActivity} reload={reload} />)
  expect(text(shown(null))).toContain("4Comptes rattachés2Élèves actifs (14 j)JamaisDernière activité")
  expect(shown(0)).toContain("Aujourd'hui")
  expect(shown(3)).toContain("il y a 3 j")
})

describe("les contacts", () => {
  it("le numéro par paires, « Appeler », WhatsApp et « Retirer » ; la note en texte simple", () => {
    const html = render(<Contacts schoolPublicId="lycee" contacts={[kouassi]} reload={reload} />)
    const item = part(html, "school_contact_c1", "li")
    expect(item).toContain("07 01 02 03 04")
    expect(item).toContain("Direction")
    expect(item).toContain('href="tel:0701020304"')
    const whatsapp = tag(item, 'href="https://wa.me')
    for (const piece of ["/2250701020304", 'rel="noopener"', 'target="_blank"', "Écrire sur WhatsApp à Mme Kouassi"])
      expect(whatsapp).toContain(piece)
    expect(item).toContain('href="/teams/schools/lycee/contacts/c1/archive"')
    expect(item).toContain("&lt;b&gt;")
    expect(html).toContain('href="/teams/schools/lycee/contacts/new"')
  })

  it("sans numéro ni note : aucun lien ; sans contact : l'état vide", () => {
    const bare = render(<Contacts schoolPublicId="lycee" contacts={[{ ...kouassi, phone: null, note: null }]} reload={reload} />)
    expect(bare).not.toContain("tel:")
    expect(bare).not.toContain("wa.me")
    const none = render(<Contacts schoolPublicId="lycee" contacts={[]} reload={reload} />)
    expect(none).toContain("Aucun contact")
    expect(none).not.toContain("<li")
  })

  it("« Ajouter un contact » : la fonction ne se devine pas", () => {
    const html = render(<NewContact schoolPublicId="lycee" />)
    expect(tag(html, 'id="contact-form"')).toContain('action="/teams/schools/lycee/contacts"')
    expect(tag(html, 'name="contact\\[full_name\\]"')).toContain('maxLength="80"')
    expect(tag(html, 'name="contact\\[note\\]"')).toContain('maxLength="500"')
    expect(tag(html, 'name="contact\\[phone\\]"')).toContain('type="tel"')
    expect(html.match(/<option[^>]*>/g)).toHaveLength(7)
    expect(html.match(/<option[^>]*>/)?.[0]).toContain('value=""')
  })

  it("« Retirer » se confirme ; seule à son adresse, la page a un retour", () => {
    const html = render(<ArchiveContact schoolPublicId="lycee" publicId="c1" fullName="Mme Kouassi" />)
    expect(html).toContain("Retirer Mme Kouassi ?")
    expect(tag(html, 'id="archive-contact-form-c1"')).toContain('action="/teams/schools/lycee/contacts/c1"')
    expect(html).toContain("Retour à l'établissement")
    expect(html).toContain("gardent son nom")
  })
})

describe("le journal", () => {
  const model: InteractionsModel = { schoolPublicId: "lycee", page: 1, hasOlder: false, interactions: [] }

  it("un échange : type, résultat, auteur, âge, interlocuteur, suite et note en texte simple", () => {
    const interactions = [
      exchange({ isDictated: true, contactName: "Mme Kouassi", nextStep: "Rappeler", note: "<script>alert(1)</script>" }),
      exchange({ authorName: null, outcome: "negative", kind: "visit" }),
    ]
    const html = render(<Journal {...model} interactions={interactions} reload={reload} />)
    for (const piece of [
      "Appel",
      "Positif",
      "Dicté",
      "Awa Koné · ",
      "il y a environ 2 heures",
      "avec Mme Kouassi",
      "Rappeler",
      "Visite",
      "Négatif",
    ])
      expect(html, piece).toContain(piece)
    expect(html).toContain("Ancien membre")
    expect(html).toContain("&lt;script&gt;")
    expect(html).not.toContain("<script>")
    expect(html).not.toContain("Voir les échanges plus anciens")
  })

  it("aucun échange : l'état vide, et « Noter un échange » en fenêtre", () => {
    const html = render(<Journal {...model} reload={reload} />)
    expect(html).toContain("Aucun échange noté")
    expect(html).toContain('href="/teams/schools/lycee/interactions/new"')
  })

  it("« Noter un échange » : le formulaire et son bouton", () => {
    const values = {
      source: "manual",
      kind: null,
      outcome: null,
      contact_name: null,
      contact_public_id: null,
      next_step: null,
      note: null,
      occurred_at: "2026-11-18T12:00",
      create_follow_up: false,
      follow_up_due_on: "2026-11-21",
    } as const
    const html = render(<NewInteraction schoolPublicId="lycee" values={values} contacts={[]} />)
    expect(html).toContain('id="interaction-modal"')
    expect(html).toContain("N'écrivez pas le nom d'un élève")
    expect(tag(html, 'form="interaction-form"')).toContain('type="submit"')
    expect(tag(html, 'name="interaction\\[follow_up_due_on\\]"')).toContain('value="2026-11-21"')
  })
})

describe("le rapport pédagogique", () => {
  it("CA-29 : quatre chiffres, les matières, les notions et la synthèse en texte simple", () => {
    const html = render(<PedagogyReport {...report} />)
    expect(html).toContain("Lycée Classique · 30 derniers jours")
    expect(html).toContain("18 novembre 2026")
    expect(tag(html, "#school_crm")).toContain('href="/teams/schools/lycee#school_crm"')
    expect(count(html, 'data-testid="figure"')).toBe(4)
    const figure = (name: string) => html.slice(html.indexOf(`data-testid="figure-${name}"`)).match(/text-3xl[^>]*>([^<]*)/)?.[1]
    expect(["active", "assignments", "submission", "success"].map(figure)).toEqual(["2", "1", "50 %", "—"])
    expect(html).toContain("Mathématiques")
    expect(html).toContain("80 %")
    expect(html).toContain("1 élève<")
    expect(count(html, 'class="whitespace-pre-line"')).toBe(2)
    expect(html).toContain("&lt;b&gt;Bon&lt;/b&gt;")
    expect(html).toContain("Copier la synthèse")
  })

  it("s'imprime proprement : les actions cachées, les lignes entières, le tableau qui défile", () => {
    const html = render(<PedagogyReport {...report} />)
    expect(count(html, "print:hidden")).toBeGreaterThanOrEqual(3)
    expect(html).toContain('<tr class="border-t border-line print:break-inside-avoid">')
    expect(html).toContain("overflow-x-auto")
    expect(html.match(/<button[^>]*print:hidden[^>]*>/)?.[0]).toContain("hidden=")
  })

  it("en attente ou en échec, les chiffres restent ; sans matière ni notion, un texte ; CA-30 : sans activité, un vide", () => {
    const pending = render(<PedagogyReport {...report} generation={{ ...report.generation, status: "pending", ready: null }} />)
    expect(pending).toContain("Rédaction de la synthèse")
    expect(count(pending, 'data-testid="figure"')).toBe(4)
    const failed = render(
      <PedagogyReport {...report} generation={{ ...report.generation, status: "failed", errorCode: "timeout", ready: null }} />,
    )
    expect(failed).toContain("Réessayer")
    expect(count(failed, 'data-testid="figure"')).toBe(4)
    const bare = report.report && render(<PedagogyReport {...report} report={{ ...report.report, subjects: [], gaps: [] }} />)
    expect(bare).toContain("Aucun exercice terminé sur la période.")
    expect(bare).toContain("Aucune notion à retravailler pour le moment.")
    const none = render(<PedagogyReport {...report} report={null} />)
    expect(none).toContain("Pas encore assez d'activité")
    expect(none).not.toContain('data-testid="figure"')
  })
})

describe("les gestes", () => {
  let root: Root
  let place: HTMLElement
  let sent: string[]
  let served: () => Response
  const user = { name: "Équipe", role: "team" as const, detail: null, avatarUrl: null, publicId: null, about: null }
  const shell = { shell: { ...EMPTY_SHELL, user }, theme: null, path: "/teams/schools/lycee" }
  const mount = (screen: ReactNode) => act(async () => root.render(<ShellContext value={shell}>{screen}</ShellContext>))
  const click = (label: string) =>
    act(async () => {
      const target = [...place.querySelectorAll<HTMLElement>("a, button")].find(({ textContent }) => textContent?.includes(label))
      if (!target) throw new Error(`bouton absent : ${label}`)
      target.click()
    })

  beforeEach(() => {
    sent = []
    place = document.body.appendChild(document.createElement("div"))
    root = createRoot(place)
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      sent.push(`${init?.method ?? "GET"} ${url}`)
      return served()
    })
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    place.remove()
  })

  it("« Voir les échanges plus anciens » ajoute la page suivante ; une panne se dit et se relance", async () => {
    const page = (number: number, hasOlder: boolean, note: string): InteractionsModel => ({
      schoolPublicId: "lycee",
      page: number,
      hasOlder,
      interactions: [exchange({ note })],
    })
    served = () => Response.json({}, { status: 500 })
    await mount(<Journal {...page(1, true, "un")} reload={reload} />)
    await click("plus anciens")
    expect(place.querySelector("[role=alert]")).not.toBeNull()
    served = () => Response.json(page(2, true, "deux"))
    await click("Réessayer")
    expect(sent).toEqual(Array(2).fill("GET /api/teams/schools/lycee/interactions?page=2"))
    expect([...place.querySelectorAll("li > p")].map(({ textContent }) => textContent)).toEqual(["un", "deux"])
    expect(place.querySelector('#school_crm_journal_page_3 a[href="/teams/schools/lycee/interactions?page=3"]')).not.toBeNull()

    // Un nouvel échange décale les pages : la suite se referme.
    await mount(<Journal {...page(1, true, "nouveau")} reload={reload} />)
    expect(place.querySelectorAll("li")).toHaveLength(1)
  })

  it("CA-30 : « Rapport pédagogique » dit dans la carte l'école sans activité, puis un refus", async () => {
    served = () => Response.json({ noActivity: true })
    await mount(<AssistantsCard schoolPublicId="lycee" configured />)
    await click("Rapport pédagogique")
    expect(sent).toEqual(["POST /api/teams/schools/lycee/pedagogy-reports"])
    const answer = () => place.querySelector("#school_crm_briefing")
    expect(answer()?.textContent).toContain("Pas encore assez d'activité")
    served = () => Response.json({ errors: { base: ["Déjà en cours."] } }, { status: 409 })
    await click("Rapport pédagogique")
    expect(answer()?.querySelector("[role=status]")?.textContent).toBe("Déjà en cours.")
    served = () => Response.json({ errors: { base: ["Indisponible."] } }, { status: 503 })
    await click("Rapport pédagogique")
    expect(answer()?.querySelector("[role=alert]")?.textContent).toBe("Indisponible.")
  })

  it("« Réessayer », dans le rapport, montre la nouvelle synthèse sur place", async () => {
    const retryHref = "/teams/schools/lycee/pedagogy-reports"
    const failed = { ...report.generation, status: "failed", errorCode: "timeout", ready: null, retryHref } as const
    await mount(<PedagogyReport {...report} generation={failed} />)
    served = () => Response.json({ redirect: "/teams/pedagogy-reports/gen2", generation: { ...report.generation, publicId: "gen2" } })
    expect(place.querySelector(`a[href="${retryHref}"]`)).not.toBeNull()
    await click("Réessayer")
    expect(sent).toEqual(["POST /api/teams/schools/lycee/pedagogy-reports"])
    expect(place.querySelector("#generation_gen2")?.textContent).toContain("Les fractions inquiètent")
  })

  it("un refus sans champ se lit en tête de « Changer l'étape »", async () => {
    await mount(<StageCard {...stage} reload={reload} />)
    served = () => Response.json({ errors: { base: ["Réessayez."] } }, { status: 422 })
    await click("Enregistrer")
    expect(sent).toEqual(["PATCH /api/teams/schools/lycee/stage"])
    expect(place.querySelector("#crm-stage-form [role=alert]")?.textContent).toBe("Réessayez.")
  })
})
