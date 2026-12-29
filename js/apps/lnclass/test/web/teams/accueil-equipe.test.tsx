import { InboxItem } from "@lnclass/domain/analytics/entities/inbox-item"
import { SchoolSelection } from "@lnclass/domain/school/dtos/school-selection"
import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { CodeRegenerationModel } from "#contracts/teams/code-regenerations.ts"
import type { TeamHomeModel, TeamInboxItem } from "#contracts/teams/homes.ts"
import type { ReferentialModel } from "#contracts/teams/referentials.ts"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { MINUS, NBSP } from "#web/screens/teams/cockpit-helper.ts"
import { NewCodeRegeneration } from "#web/screens/teams/code-regenerations/new.tsx"
import { codeRegenerationFilterLabels, codeRegenerationSelectionLabel } from "#web/screens/teams/code-regenerations-helper.ts"
import { HomeFollowUps } from "#web/screens/teams/crm/home-follow-ups/show.tsx"
import { DrenaDeletion } from "#web/screens/teams/drenas/deletion.tsx"
import { EditDrena } from "#web/screens/teams/drenas/edit.tsx"
import { Drenas } from "#web/screens/teams/drenas/index.tsx"
import { NewDrena } from "#web/screens/teams/drenas/new.tsx"
import { TeamHome } from "#web/screens/teams/homes/show.tsx"
import { Referential } from "#web/screens/teams/referentials/show.tsx"
import {
  INBOX_ICONS,
  teamHomeDate,
  teamInboxAge,
  teamInboxPath,
  teamPulseChange,
  teamPulseDays,
} from "#web/screens/teams/team-home-helper.ts"

// Remplacé par vite dans l'application.
vi.stubGlobal("__ASSETS_VERSION__", "test")

const user = { name: "Aya Koné", role: "team" as const, detail: null, avatarUrl: null, publicId: null, about: null }
const render = (screen: ReactNode): string =>
  renderToStaticMarkup(<ShellContext value={{ shell: { ...EMPTY_SHELL, user }, theme: null, path: "/teams" }}>{screen}</ShellContext>)
/** Le texte lu, sans balise. */
const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, "")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
/** Le morceau de page d'un élément, de son identifiant à la balise fermante donnée. */
const part = (html: string, id: string, tag: string): string => {
  const start = html.indexOf(`id="${id}"`)
  expect(start, id).toBeGreaterThan(-1)
  return html.slice(start, html.indexOf(`</${tag}>`, start))
}

describe("mise en forme de l'accueil", () => {
  it("chaque sorte mène à l'écran qui la traite, avec son icône", () => {
    expect(teamInboxPath({ kind: "study_room_report", reference: "r" })).toBe("/teams/study-room-reports")
    expect(teamInboxPath({ kind: "pending_teacher", reference: "sch_1" })).toBe("/teams/schools/sch_1")
    expect(teamInboxPath({ kind: "deletion_request", reference: "r" })).toBe("/teams/deletion-requests")
    expect(Object.keys(INBOX_ICONS).sort()).toEqual([...InboxItem.KINDS].sort())
  })

  it("l'âge, les jours du pouls, la variation et la date", () => {
    expect([0, 1, 3].map(teamInboxAge)).toEqual(["reçu aujourd'hui", "en attente depuis 1 jour", "en attente depuis 3 jours"])
    expect(["2026-12-08", "2026-12-07"].map(teamPulseDays)).toEqual(["lun.–mar.", "lun."])
    expect([4, -50, 0, null].map(teamPulseChange)).toEqual([`↑ +4${NBSP}%`, `↓ ${MINUS}50${NBSP}%`, `0${NBSP}%`, "—"])
    expect(teamHomeDate("2026-12-08")).toBe("Mardi 8 décembre")
  })
})

describe("accueil de l'équipe", () => {
  const waiting = (given: Partial<TeamInboxItem> = {}): TeamInboxItem => ({
    kind: "pending_teacher",
    reference: "sch_1",
    account: "Kofi Yao · Lycée de Bouaké",
    ageDays: 5,
    due: null,
    ...given,
  })
  const home: TeamHomeModel = {
    today: "2026-12-08",
    inbox: { shown: [], folded: [], capped: false },
    pulse: { learners: 26, change: 4 },
    figures: { signups: 2, activeTeachers: null, atRisk: 1 },
    canInvite: true,
    canManageBlog: true,
    canManageCrm: true,
    archivedStaff: { shown: [], more: 0 },
  }

  it("rien à traiter : un seul lien, vers le Cockpit ; le pouls et les chiffres, un tiret sans enseignant", () => {
    const html = render(<TeamHome {...home} />)
    expect(text(part(html, "main", "h1"))).toContain("Aya")
    expect(part(html, "team_home_inbox_empty", "a")).toContain('href="/teams/dashboard"')
    expect(text(part(html, "team_home_pulse_card", "a"))).toContain("26")
    expect(text(part(html, "team_home_figures", "a"))).toContain("—")
    expect(html).toContain('id="team_home_follow_ups"')
    expect(html).not.toContain("team_home_archived_staff")
    for (const href of ["/teams/accounts", "/teams/schools", "/courses", "/teams/courses/new", "/teams/imports", "/announcements/new"])
      expect(html).toContain(`href="${href}"`)
  })

  it("trois lignes, puis les autres repliées ; l'échéance d'une suppression ; un compte sans nom", () => {
    const shown = [
      waiting(),
      waiting({ kind: "study_room_report", account: "" }),
      waiting({ kind: "deletion_request", account: "Ama", ageDays: 0, due: { dueOn: "2027-01-07", stage: "soon" } }),
    ]
    const html = render(<TeamHome {...home} inbox={{ shown, folded: [waiting(), waiting()], capped: true }} />)
    expect(html.match(/data-kind="/g)).toHaveLength(5)
    expect(part(html, "team_home_inbox_more", "details").match(/data-kind="/g)).toHaveLength(2)
    expect(text(html)).toContain("en attente depuis 5 jours")
    expect(html).toContain("bg-warning-soft")
    expect(html).not.toContain("team_home_inbox_empty")
  })

  it("chaque droit retire son lien ; les directions retirées et leur date", () => {
    const row = { name: "Awa Koné", schoolPublicId: "sch_1", schoolName: "Lycée de Bouaké" }
    const html = render(
      <TeamHome
        {...home}
        canInvite={false}
        canManageBlog={false}
        canManageCrm={false}
        archivedStaff={{
          shown: [
            { ...row, gender: "female", archivedOn: "2026-10-03" },
            { ...row, gender: "male", archivedOn: "2026-10-01" },
          ],
          more: 1,
        }}
      />,
    )
    for (const gone of ["/teams/invitations/new", "team_home_blog_shortcut", "team_home_follow_ups"]) expect(html).not.toContain(gone)
    expect(text(html)).toContain("3 octobre 2026")
    expect(text(html)).toContain("1er octobre 2026")
    expect(part(html, "team_home_archived_staff", "a")).toContain('href="/teams/schools/sch_1"')
    expect(html).toContain("team_home_archived_staff_more")
  })

  it("« À relancer » : le nombre, trois écoles avec leur raison, puis combien d'autres ; sinon, rien à relancer", () => {
    const rows = [
      { schoolName: "Lycée Un", reason: "overdue" as const },
      { schoolName: "Lycée Deux", reason: "usage_lost" as const },
    ]
    const html = render(<HomeFollowUps count={5} rows={rows} />)
    expect(html).toContain('href="/teams/follow-ups"')
    for (const said of ["5", "Lycée Un", "Relance échue", "Perte d'usage", "et 3 autres", "Voir mes relances"])
      expect(text(html)).toContain(said)
    expect(text(render(<HomeFollowUps count={2} rows={rows} />))).not.toContain("autres")
    const empty = render(<HomeFollowUps count={0} rows={[]} />)
    expect(text(empty)).toContain("Rien à relancer aujourd'hui")
    expect(empty).not.toContain("data-count")
  })
})

describe("référentiel", () => {
  const model: ReferentialModel = {
    drenasCount: 1,
    levels: [
      { slug: "6eme", name: "6ème", seriesNames: [] },
      { slug: "tle", name: "Tle", seriesNames: ["D"] },
    ],
    seriesCount: 2,
    materialsCount: 3,
    classroomPlanTotal: 77,
    illustrationsCount: 1,
    holidays: [{ publicId: "h1", label: "Noël 2026", startsOn: "2026-12-21", endsOn: "2027-01-03" }],
    canManagePilot: true,
  }

  it("six tuiles, la structure et les vacances", () => {
    const html = render(<Referential {...model} />)
    expect(part(html, "team_referential", "ul").match(/Gérer/g)).toHaveLength(6)
    expect(text(part(html, "team_referential", "ul"))).toContain("1 illustration d'annonce")
    expect(text(part(html, "level_6eme", "li"))).toContain("Sans série")
    expect(text(part(html, "level_tle", "li"))).toContain("D")
    expect(text(part(html, "vacances", "section"))).toContain("Du 21 déc. 2026 au 3 jan. 2027")
    expect(html).toContain('aria-label="Supprimer la période Noël 2026"')
    expect(html).toContain('href="/teams/study-room-pilot"')
  })

  it("vide : chaque section le dit, sans l'essai des salles d'étude", () => {
    const html = render(<Referential {...model} levels={[]} holidays={[]} canManagePilot={false} />)
    expect(text(html)).toContain("Aucun niveau pour l'instant.")
    expect(text(html)).toContain("Aucune période pour l'instant.")
    expect(html).not.toContain("/teams/study-room-pilot")
  })
})

describe("DRENA", () => {
  const drena = { publicId: "d1", slug: "drena-abidjan-1", name: "Abidjan 1", schoolsCount: 2, classroomsCount: 7 }

  it("la liste, son menu et l'état vide", () => {
    const html = render(<Drenas drenas={[drena]} />)
    expect(text(part(html, "drena_d1", "tr"))).toContain("Abidjan 1drena-abidjan-127")
    expect(html).toContain('href="/teams/drenas/d1/deletion"')
    expect(html).not.toContain("drenas_empty")
    expect(text(render(<Drenas drenas={[]} />))).toContain("Aucune DRENA pour l'instant")
  })

  it("création, renommage avec le slug rappelé, suppression confirmée avec son retour", () => {
    expect(render(<NewDrena />)).toContain('maxLength="80"')
    const edited = render(<EditDrena publicId="d1" slug="drena-abidjan-1" values={{ name: "Abidjan 1" }} />)
    expect(part(edited, "drena_name_hint", "p")).toMatch(/<code[^>]*>drena-abidjan-1/)
    expect(edited).toContain('value="Abidjan 1"')
    const deletion = render(<DrenaDeletion publicId="d1" name="Abidjan 1" />)
    expect(text(deletion)).toContain("Supprimer la DRENA « Abidjan 1 » ?")
    expect(deletion).toContain('id="back-to-drenas"')
    expect(deletion).toContain('id="delete-drena-d1-form"')
  })
})

describe("régénération de masse", () => {
  const model: CodeRegenerationModel = {
    target: "school_codes",
    selection: { drena: "d1" },
    currentYearOnly: true,
    count: 2,
    scope: { drenaName: "Abidjan 1", schoolName: null },
    schoolYear: "2026-2027",
  }
  const question = (given: Partial<CodeRegenerationModel>) =>
    text(part(render(<NewCodeRegeneration {...model} {...given} />), "code_regeneration_question", "p"))

  it("une DRENA : le nombre, son nom, aucun nombre à taper", () => {
    const html = render(<NewCodeRegeneration {...model} />)
    expect(question({})).toContain("Régénérer le code de 2 établissements de la DRENA Abidjan 1 ?")
    expect(html).toContain('name="code_regeneration[selection][drena]"')
    expect(part(html, "code_regeneration_rules", "ul").match(/<li>/g)).toHaveLength(3)
    expect(html).not.toContain("code_regeneration_typed_count")
    expect(html).toContain('id="back-to-schools"')
  })

  it("sans DRENA : les autres filtres et le nombre à taper", () => {
    const scope = { drenaName: null, schoolName: null }
    const html = render(<NewCodeRegeneration {...model} selection={{ school_type: "private", search: "saint" }} count={1} scope={scope} />)
    expect(text(part(html, "code_regeneration_filters", "p"))).toContain("Filtres : Privé · « saint »")
    expect(text(html)).toContain("Tapez 1 pour confirmer")
    expect(html).toMatch(/<input[^>]*inputMode="numeric"[^>]*id="code_regeneration_typed_count"/)
  })

  it("les liens d'un établissement : l'année en cours, ou toutes, l'un menant à l'autre", () => {
    const links = {
      target: "classroom_links" as const,
      selection: { school: "s1" },
      scope: { drenaName: null, schoolName: "Lycée Moderne" },
    }
    expect(question(links)).toContain("Régénérer le lien de 2 classes de Lycée Moderne ?")
    const year = part(render(<NewCodeRegeneration {...model} {...links} />), "code_regeneration_year", "p")
    expect(text(year)).toContain("Classes de l'année 2026-2027 seulement.")
    expect(year).toContain("all_years=1")
    const all = part(render(<NewCodeRegeneration {...model} {...links} currentYearOnly={false} />), "code_regeneration_year", "p")
    expect(text(all)).toContain("Classes de toutes les années.")
    expect(all).not.toContain("all_years=1")
  })

  it("rien à régénérer : la raison, sans bouton pour confirmer", () => {
    const html = render(<NewCodeRegeneration {...model} count={0} />)
    expect(text(part(html, "code_regeneration_empty", "div"))).toContain("Aucun établissement à régénérer.")
    expect(html).not.toMatch(/<button[^>]*form="code-regeneration-form"/)
  })

  it("les filtres se lisent dans l'ordre de la liste, une valeur hors liste est ignorée", () => {
    const labels = (given: Record<string, string>) => codeRegenerationFilterLabels(SchoolSelection.from(given))
    expect(labels({ drena: "x", school_type: "private", cycle: "first", status: "draft", search: "moderne" })).toEqual([
      "Privé",
      "Premier cycle",
      "Brouillon",
      "« moderne »",
    ])
    expect(labels({ school_type: "secret", cycle: "third", status: "gone" })).toEqual([])
  })

  it.each([
    ["school_codes", { drena: "x", cycle: "both" }, "Abidjan 1", null, "Sélection : DRENA Abidjan 1 · Premier et second cycles"],
    ["classroom_links", { school: "y", school_year: "2026-2027" }, null, "Lycée Moderne", "Sélection : Lycée Moderne · année 2026-2027"],
    ["classroom_links", {}, null, null, "Sélection : Tous les établissements · toutes les années"],
  ])("la sélection du rapport (%s)", (kind, selection, drenaName, schoolName, expected) => {
    expect(codeRegenerationSelectionLabel({ kind, selection, scope: { drenaName, schoolName } })).toBe(expected)
  })
})
