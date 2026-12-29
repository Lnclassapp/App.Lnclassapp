import { WhatsappDraftPrompt } from "@lnclass/domain/crm/entities/whatsapp-draft-prompt"
import { addDays } from "@lnclass/domain/shared/calendar-date"
import { describe, expect, it } from "vitest"
import type { InteractionFormModel } from "#contracts/teams/crm/dictations.ts"
import type { FollowUpRow, FollowUpsModel, SchoolFollowUpRow } from "#contracts/teams/crm/follow-ups.ts"
import type { GenerationModel } from "#contracts/teams/crm/generations.ts"
import { AssistantsCard } from "#web/screens/teams/crm/assistants/card.tsx"
import { Briefing } from "#web/screens/teams/crm/briefings/briefing.tsx"
import { NewDictation } from "#web/screens/teams/crm/dictations/new.tsx"
import { Ready } from "#web/screens/teams/crm/dictations/ready.tsx"
import { EditFollowUpAssignee } from "#web/screens/teams/crm/follow-ups/edit.tsx"
import { FollowUps } from "#web/screens/teams/crm/follow-ups/index.tsx"
import { NewFollowUp } from "#web/screens/teams/crm/follow-ups/new.tsx"
import { SchoolFollowUps } from "#web/screens/teams/crm/follow-ups/school.tsx"
import { Generation } from "#web/screens/teams/crm/generations/generation.tsx"
import { Draft, whatsappHref } from "#web/screens/teams/crm/whatsapp-drafts/draft.tsx"
import { NewWhatsappDraft } from "#web/screens/teams/crm/whatsapp-drafts/new.tsx"
import { part, render, tag, text } from "../shared/render.tsx"

const TODAY = "2026-11-18"
const row = (given: Partial<SchoolFollowUpRow> = {}): SchoolFollowUpRow => ({
  publicId: "rel1",
  assigneeName: "Awa Koné",
  dueOn: TODAY,
  reason: "Rappeler la direction",
  reassignable: false,
  ...given,
})
const count = (html: string, pattern: string): number => html.split(pattern).length - 1

describe("relances d'une école", () => {
  const block = (followUps: SchoolFollowUpRow[]) =>
    render(<SchoolFollowUps schoolPublicId="lycee" today={TODAY} followUps={followUps} reload={() => {}} />)

  it("aucune : l'état vide, et « Nouvelle relance » en modale", () => {
    const html = block([])
    expect(html).not.toContain("<li")
    expect(html).toContain('href="/teams/schools/lycee/follow-ups/new"')
  })

  it("l'échéance se lit : aujourd'hui, demain, la date, ou « Échue » ; un destinataire parti est signalé", () => {
    const html = block([
      row(),
      row({ publicId: "rel2", dueOn: addDays(TODAY, 1) }),
      row({ publicId: "rel3", dueOn: addDays(TODAY, -2), assigneeName: null, reassignable: true }),
    ])
    expect(text(part(html, "school_follow_up_rel1", "p"))).toBe("Aujourd'hui")
    expect(text(part(html, "school_follow_up_rel2", "p"))).toBe("Demain")
    const late = html.slice(html.indexOf('id="school_follow_up_rel3"'))
    expect(late).toContain('dateTime="2026-11-16"')
    expect(late).toContain("Échue")
    expect(late).toContain('class="text-warning"')
    expect(count(html, "Échue")).toBe(1)
    expect(count(html, "/assignee/edit")).toBe(1)
    for (const id of ["rel1", "rel2", "rel3"]) {
      expect(html).toContain(`action="/teams/follow-ups/${id}/completion"`)
      expect(html).toContain(`href="/teams/follow-ups/${id}/whatsapp-draft/new"`)
    }
  })
})

describe("la page « Relances »", () => {
  const listed: FollowUpRow = { ...row(), schoolPublicId: "lycee", schoolName: "Lycée Classique", drenaName: "Abidjan 1" }
  const empty = { rows: [], page: 1, pages: 1 }
  const model: FollowUpsModel = { today: TODAY, tab: "signals", allSchools: false, signals: empty, mine: empty, orphans: null }

  it("vide : deux onglets, « À relancer » ouvert, un vide chacun ; trois pour l'admin", () => {
    const html = render(<FollowUps {...model} />)
    expect(count(html, 'role="tab"')).toBe(2)
    expect(tag(html, 'id="follow-ups-panel-signals"')).not.toContain("hidden")
    expect(tag(html, 'id="follow-ups-panel-mine"')).toContain("hidden")
    expect(html).toContain("Aucune relance ouverte")
    expect(count(render(<FollowUps {...model} orphans={empty} tab="orphans" />), 'role="tab"')).toBe(3)
  })

  it("CA-13 : « Mes relances » en tableau et en cartes, le nom de l'école mène à son suivi", () => {
    const html = render(<FollowUps {...model} tab="mine" mine={{ rows: [listed], page: 1, pages: 2 }} />)
    expect(tag(html, 'id="follow-ups-panel-mine"')).not.toContain("hidden")
    expect(html).toContain('id="follow_up_row_rel1"')
    expect(html).toContain('id="follow_up_card_rel1"')
    expect(count(html, 'href="/teams/schools/lycee#school_crm"')).toBe(2)
    expect(html).toContain("mine_page=2")
    expect(html).toContain('id="follow-up-menu-row-rel1"')
    expect(html).toContain('id="follow-up-menu-card-rel1"')
  })

  it("CA-15 à CA-20 : les raisons en badges ; « Toutes les écoles » ajoute le responsable", () => {
    const rows = [
      {
        schoolPublicId: "lycee",
        schoolName: "Lycée Classique",
        drenaName: "Abidjan 1",
        ownerName: null,
        reasons: ["overdue", "usage_lost", "demo_stalled", "registered_idle"] as const,
      },
    ].map((one) => ({ ...one, reasons: [...one.reasons] }))
    const mine = render(<FollowUps {...model} signals={{ rows, page: 1, pages: 1 }} />)
    for (const reason of ["Relance échue", "Perte d'usage", "Démo sans suite", "Inscrite sans démarrage"])
      expect(count(mine, reason), reason).toBe(2)
    expect(mine).toContain('href="/teams/schools/lycee#school_crm"')
    expect(mine).not.toContain("Sans responsable")
    const all = render(<FollowUps {...model} allSchools signals={{ rows, page: 1, pages: 1 }} />)
    expect(count(all, "Sans responsable")).toBe(2)
    expect(tag(all, 'aria-current="true"')).toContain("scope=all")
  })
})

describe("les modales d'une relance", () => {
  const members = [
    { publicId: "awa", name: "Awa Koné" },
    { publicId: "yao", name: "Yao Kouassi" },
  ]

  it("nouvelle : l'échéance, le destinataire choisi et la raison", () => {
    const html = render(
      <NewFollowUp schoolPublicId="lycee" members={members} values={{ due_on: "2026-11-21", assignee_public_id: "yao" }} />,
    )
    expect(tag(html, "<dialog") || html).toContain("dialog")
    expect(tag(html, 'id="follow-up-form"')).toContain('action="/teams/schools/lycee/follow-ups"')
    expect(tag(html, 'name="follow_up\\[due_on\\]"')).toContain('value="2026-11-21"')
    expect(tag(html, 'value="yao"')).toContain("selected")
    expect(tag(html, 'name="follow_up\\[reason\\]"')).toContain('maxLength="200"')
    expect(tag(html, 'form="follow-up-form"')).toContain('type="submit"')
  })

  it("réattribuer : rien n'est choisi quand le destinataire n'est plus proposé", () => {
    const form = (assignee_public_id: string | null) =>
      render(<EditFollowUpAssignee followUpPublicId="rel1" members={members} values={{ assignee_public_id }} />)
    expect(tag(form(null), 'value="(awa|yao)"')).not.toContain("selected")
    const html = form("awa")
    expect(tag(html, 'value="awa"')).toContain("selected")
    expect(tag(html, 'id="follow-up-assignee-form"')).toContain('action="/teams/follow-ups/rel1/assignee"')
  })
})

describe("les assistants", () => {
  const generation = { publicId: "gen1", errorCode: null, retryHref: "/teams/schools/lycee/briefing", ready: null } as const
  const state = (model: GenerationModel) => render(<Generation generation={model}>{() => <p>prête</p>}</Generation>)

  it("CA-23 : sans clé, le badge et aucun bouton ; avec, les trois assistants", () => {
    const off = render(<AssistantsCard schoolPublicId="lycee" configured={false} />)
    expect(off).toContain("Assistant non configuré")
    expect(off).not.toContain("<button")
    const on = render(<AssistantsCard schoolPublicId="lycee" configured />)
    expect(on).not.toContain("Assistant non configuré")
    expect(on).toContain('href="/teams/schools/lycee/dictation/new"')
    expect(on).toContain('href="/teams/schools/lycee/pedagogy-reports"')
    expect(on).toContain('id="school_crm_briefing"')
    expect(count(on, "ui-button-secondary")).toBe(3)
  })

  it("en attente : l'étiquette de son type, annoncée ; prête : la réponse", () => {
    for (const [kind, label] of [
      ["briefing", "Préparation de la fiche"],
      ["dictation", "Écoute du compte rendu"],
      ["whatsapp_draft", "Rédaction du message"],
      ["pedagogy_report", "Rédaction de la synthèse"],
    ] as const) {
      const html = state({ ...generation, kind, status: "pending" })
      expect(tag(html, 'id="generation_gen1"')).toContain('aria-busy="true"')
      expect(tag(html, 'id="generation_gen1"')).toContain('aria-live="polite"')
      expect(html).toContain(label)
    }
    const done = state({ ...generation, kind: "briefing", status: "done" })
    expect(done).toContain("prête")
    expect(done).not.toContain("aria-busy")
  })

  it("CA-24 : en échec, le message de son code, et « Réessayer » s'il y a de quoi relancer", () => {
    for (const [errorCode, message] of [
      ["timeout", "Il a mis trop de temps."],
      ["provider_error", "Réessayez dans un instant."],
      ["invalid_response", "Réessayez dans un instant."],
      ["not_configured", "L'assistant n'est pas configuré."],
    ] as const) {
      const html = state({ ...generation, kind: "briefing", status: "failed", errorCode })
      expect(html).toContain('role="alert"')
      expect(html).toContain("L'assistant n'a pas répondu")
      expect(html).toContain(message)
      expect(html).toContain('href="/teams/schools/lycee/briefing"')
      expect(html).toContain("Réessayer")
    }
    const lost = state({ ...generation, kind: "whatsapp_draft", status: "failed", errorCode: "timeout", retryHref: null })
    expect(lost).not.toContain("Réessayer")
  })

  it("la fiche : ses lignes en texte simple, son âge et « Régénérer »", () => {
    const createdAt = new Date(Date.now() - 5 * 60_000).toISOString()
    const html = render(<Briefing lines={["<b>Un</b>", "Deux"]} createdAt={createdAt} onRegenerate={() => {}} />)
    expect(count(html, "<li")).toBe(2)
    expect(html).toContain("&lt;b&gt;Un&lt;/b&gt;")
    expect(text(html)).toContain("Préparée il y a 5 minutes")
    expect(html).toContain("Régénérer")
  })
})

describe("« Message de relance »", () => {
  it("la relance et « Rédiger le message » ; sans clé, le badge seul", () => {
    const html = render(<NewWhatsappDraft followUpPublicId="rel1" reason="Rappeler pour le devis" configured />)
    expect(html).toContain('id="whatsapp-draft-modal"')
    expect(text(part(html, "whatsapp_draft", "p"))).toContain("Rappeler pour le devis")
    expect(html).toContain("Rédiger le message")
    const off = render(<NewWhatsappDraft followUpPublicId="rel1" reason="Rappeler" configured={false} />)
    expect(off).toContain("Assistant non configuré")
    expect(off).not.toContain("Rédiger le message")
  })

  it("CA-28 : le brouillon se modifie, se compte, se copie et s'ouvre dans WhatsApp", () => {
    const written = "Bonjour & bienvenue <b>à tous</b>"
    const html = render(<Draft publicId="gen1" text={written} recipients={[{ name: "Awa Koné", phone: "0701020304" }]} />)
    const field = tag(html, 'id="whatsapp-draft-text-gen1"')
    expect(field).toContain(`maxLength="${WhatsappDraftPrompt.MAX}"`)
    expect(field).toContain('aria-describedby="whatsapp-draft-counter-gen1"')
    expect(text(part(html, "whatsapp-draft-counter-gen1", "p"))).toContain(`${written.length}`)
    expect(html).toContain("Copier")
    expect(count(html, "<option")).toBe(1)
    const link = tag(html, 'href="https://wa.me')
    expect(link).toContain(`href="${whatsappHref("0701020304", written).replaceAll("'", "&#x27;")}"`)
    expect(link).toContain('target="_blank"')
    expect(link).toContain("noopener")
    expect(html).not.toContain("<b>à tous")
    expect(whatsappHref("0701020304", "Bonjour & à bientôt")).toBe("https://wa.me/2250701020304?text=Bonjour%20%26%20%C3%A0%20bient%C3%B4t")
  })

  it("sans numéro : « Copier » seul, et comment ouvrir WhatsApp", () => {
    const html = render(<Draft publicId="gen1" text="Bonjour" recipients={[]} />)
    expect(html).toContain("Copier")
    expect(html).not.toContain("<select")
    expect(html).not.toContain("wa.me")
    expect(html).toContain("Ajoutez un contact avec un numéro pour ouvrir WhatsApp.")
  })
})

describe("« Dicter un compte rendu »", () => {
  const values: InteractionFormModel["values"] = {
    source: "dictation",
    kind: "call",
    outcome: "positive",
    contact_name: "Mme Kouassi",
    contact_public_id: null,
    next_step: "Envoyer la plaquette",
    note: "Directrice <script>alert(1)</script>",
    occurred_at: "2026-11-18T09:30",
    create_follow_up: true,
    follow_up_due_on: "2026-11-23",
  }
  const form = { schoolPublicId: "lycee", values, contacts: [{ publicId: "c1", name: "Mme Kouassi" }] }
  const prefilled = (structured: boolean, given: Partial<typeof values> = {}) =>
    render(
      <NewDictation
        schoolPublicId="lycee"
        prefill={{ generationPublicId: "gen1", structured, form: { ...form, values: { ...values, ...given } } }}
      />,
    )

  it("l'enregistreur : prêt, minuteur, aperçu, fichier de repli, et « Saisir à la main »", () => {
    const html = render(<NewDictation schoolPublicId="lycee" prefill={null} />)
    expect(html).toContain('id="dictation-modal"')
    expect(tag(html, 'id="dictation-form"')).toContain('action="/teams/schools/lycee/dictation"')
    expect(tag(html, 'id="dictation-audio"')).toContain('accept="audio/*"')
    expect(tag(html, 'id="dictation-error"')).toContain("hidden")
    expect(text(html)).toContain("00:00")
    expect(text(html)).toContain("3:00")
    expect(tag(html, 'href="/teams/schools/lycee/interactions/new"')).not.toBe("")
    expect(text(html)).toContain("Saisir à la main")
  })

  it("CA-25 : la dictée remplit « Noter un échange », en texte simple, à relire avant d'enregistrer", () => {
    const html = prefilled(true)
    expect(tag(html, 'id="dictation_prefill_gen1"')).toContain("data-prefilled")
    expect(html).toContain("Pré-rempli par l'assistant : vérifiez avant d'enregistrer.")
    expect(tag(html, 'id="interaction-form"')).toContain('action="/teams/schools/lycee/interactions"')
    expect(tag(html, 'name="interaction\\[source\\]"')).toContain('value="dictation"')
    expect(tag(html, 'value="call"')).toContain("checked")
    expect(tag(html, 'value="positive"')).toContain("checked")
    expect(html).toContain('<option value="c1">Mme Kouassi</option>')
    expect(tag(html, 'name="interaction\\[contact_name\\]"')).toContain('value="Mme Kouassi"')
    expect(tag(html, 'name="interaction\\[next_step\\]"')).toContain('value="Envoyer la plaquette"')
    expect(tag(html, 'name="interaction\\[occurred_at\\]"')).toContain('value="2026-11-18T09:30"')
    expect(tag(html, 'type="checkbox"')).toContain("checked")
    expect(tag(html, 'name="interaction\\[follow_up_due_on\\]"')).toContain('value="2026-11-23"')
    expect(html).toContain("&lt;script&gt;alert(1)")
    expect(html).not.toContain("<script>alert")
    expect(tag(html, 'form="interaction-form"')).toContain('type="submit"')
  })

  it("CA-27 : sans structure, l'avertissement et la note seule", () => {
    const html = prefilled(false, { kind: null, outcome: null, contact_name: null, next_step: null, create_follow_up: false })
    expect(html).toContain("L'assistant n'a pas su structurer : la transcription est dans la note.")
    expect(html).toContain("bg-warning-soft")
    expect(html).not.toContain('checked=""')
  })

  it("la dictée écoutée : le formulaire se charge à sa place", () => {
    expect(render(<Ready prefillPath="/teams/schools/lycee/dictation/new?generation=gen1" />)).toContain('role="status"')
  })
})
