import { Feature } from "@lnclass/domain/analytics/entities/feature"
import { FeatureVerdict } from "@lnclass/domain/analytics/entities/feature-verdict"
import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { CockpitFrameModel } from "#contracts/teams/cockpit/base.ts"
import type { ContentsModel } from "#contracts/teams/cockpit/contents.ts"
import type { FeaturesModel } from "#contracts/teams/cockpit/features.ts"
import type { FunnelsModel } from "#contracts/teams/cockpit/funnels.ts"
import type { RetentionsModel } from "#contracts/teams/cockpit/retentions.ts"
import type { SchoolHealthsModel } from "#contracts/teams/cockpit/school-healths.ts"
import type { DashboardModel } from "#contracts/teams/dashboards.ts"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { Bars } from "#web/screens/teams/cockpit/bars.tsx"
import { ShowContents } from "#web/screens/teams/cockpit/contents/show.tsx"
import {
  contentsBadge,
  contentsCoverageTable,
  contentsDetails,
  contentsPercent,
  contentsPeriodLabel,
  contentsPointsDelta,
} from "#web/screens/teams/cockpit/contents-helper.ts"
import { Delta } from "#web/screens/teams/cockpit/delta.tsx"
import { ShowFeatures } from "#web/screens/teams/cockpit/features/show.tsx"
import { featureBarWidth, featureDays, featurePercent, VERDICT_TONES } from "#web/screens/teams/cockpit/features-helper.ts"
import { ShowFunnels } from "#web/screens/teams/cockpit/funnels/show.tsx"
import { ShowRetentions } from "#web/screens/teams/cockpit/retentions/show.tsx"
import { ShowSchoolHealths } from "#web/screens/teams/cockpit/school-healths/show.tsx"
import { CockpitTabs } from "#web/screens/teams/cockpit/tabs.tsx"
import {
  BAR_AREA,
  cockpitBars,
  cockpitBarsLabel,
  cockpitDelta,
  cockpitNumber,
  cockpitSourceLabel,
  cockpitStamp,
  cockpitWeekLabel,
  dayLabel,
  MIN_BAR,
  MINUS,
  NBSP,
} from "#web/screens/teams/cockpit-helper.ts"
import { ShowDashboard } from "#web/screens/teams/dashboards/show.tsx"
import { schoolHealthChange, schoolHealthPoints } from "#web/screens/teams/school-health-helper.ts"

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
const count = (html: string, piece: string): number => html.split(piece).length - 1

const MONDAYS = [
  "2026-09-14",
  "2026-09-21",
  "2026-09-28",
  "2026-10-05",
  "2026-10-12",
  "2026-10-19",
  "2026-10-26",
  "2026-11-02",
  "2026-11-09",
  "2026-11-16",
  "2026-11-23",
  "2026-11-30",
] as const
/** La semaine du 23 novembre est une semaine de vacances. */
const weeks = MONDAYS.map((monday) => ({ monday, isHoliday: monday === "2026-11-23" }))
const frame: CockpitFrameModel = { week: "2026-11-30", weeks, rolledUpAt: "2026-12-09T00:00:00Z", askedWeek: null }

describe("mise en forme du Cockpit", () => {
  it("les nombres, l'heure des chiffres et le nom d'une semaine", () => {
    expect([2450, 0, null].map(cockpitNumber)).toEqual([`2${NBSP}450`, "0", "—"])
    expect(["2026-12-09T00:00:00Z", "2026-12-09T14:05:59Z"].map(cockpitStamp)).toEqual(["09/12/2026 00:00", "09/12/2026 14:05"])
    expect(cockpitWeekLabel({ monday: "2026-11-30", isHoliday: false })).toBe("Semaine du 30 nov.")
    expect(cockpitWeekLabel({ monday: "2026-12-21", isHoliday: true })).toBe("Semaine du 21 déc. · vacances")
  })

  it("la variation porte son signe ; sans base, un tiret et jamais 0 %", () => {
    expect(cockpitDelta(110, 100)).toBe(`+10,0${NBSP}% vs S-1`)
    expect(cockpitDelta(70, 100)).toBe(`${MINUS}30,0${NBSP}% vs S-1`)
    expect(cockpitDelta(2418, 2277)).toBe(`+6,2${NBSP}% vs S-1`)
    expect(cockpitDelta(100, 100)).toBe(`0,0${NBSP}% vs S-1`)
    expect([cockpitDelta(null, 100), cockpitDelta(100, null), cockpitDelta(100, 0)]).toEqual(["—", "—", "—"])
  })

  it("les barres suivent la plus haute semaine ; un zéro reste visible", () => {
    const three = weeks.slice(-3)
    const bars = cockpitBars({ series: [50, 0, 100], weeks: three, selected: "2026-11-30" })
    expect(bars.map(({ value, height, isHoliday, isSelected }) => [value, height, isHoliday, isSelected])).toEqual([
      [50, BAR_AREA / 2, false, false],
      [0, MIN_BAR, true, false],
      [100, BAR_AREA, false, true],
    ])
    expect(new Set(bars.map(({ x }) => x)).size).toBe(3)
  })

  it("une série vide ou nulle garde la hauteur minimale ; sans semaine, aucune barre", () => {
    const two = weeks.slice(-2)
    expect(cockpitBars({ series: [], weeks: two, selected: null }).map(({ value, height }) => [value, height])).toEqual([
      [null, MIN_BAR],
      [null, MIN_BAR],
    ])
    expect(cockpitBars({ series: [0, null], weeks: two, selected: null }).map(({ height }) => height)).toEqual([MIN_BAR, MIN_BAR])
    expect(cockpitBars({ series: [], weeks: [], selected: null })).toEqual([])
    expect(cockpitBars({ series: [100], weeks: [], selected: null })).toEqual([])
  })

  it("une source hors de la liste fermée se lit « Autre »", () => {
    expect(["whatsapp", "direct"].map(cockpitSourceLabel)).toEqual(["WhatsApp", "Accès direct"])
    expect(["unknown", "newsletter", null, "secret.x", "secret", ["whatsapp"]].map(cockpitSourceLabel)).toEqual(Array(6).fill("Autre"))
  })

  it("le graphique dit sa série en clair", () => {
    expect(cockpitBarsLabel([1980, 2100, 2418], 12)).toBe(`12 semaines, de 1${NBSP}980 à 2${NBSP}418`)
    expect(cockpitBarsLabel([], 12)).toBe("Pas encore de données")
  })

  it("établissements : la variation et la petite courbe", () => {
    expect([18.2, -31, 0.2, null].map(schoolHealthChange)).toEqual([`+18${NBSP}%`, `${MINUS}31${NBSP}%`, `0${NBSP}%`, "—"])
    expect(schoolHealthPoints([10, 0, 5])).toBe("0.0,3.0 40.0,19.0 80.0,11.0")
    expect(schoolHealthPoints([4, 4, 4])).toBe("0.0,11.0 40.0,11.0 80.0,11.0")
  })

  it("contenus : pourcentages, écarts en points et période", () => {
    expect([14.4, null].map(contentsPercent)).toEqual([`14${NBSP}%`, "—"])
    expect(contentsPointsDelta(16, 14)).toBe("↑ +2 pts vs 30 j précédents")
    expect(contentsPointsDelta(15, 14)).toBe("↑ +1 pt vs 30 j précédents")
    expect(contentsPointsDelta(11, 14)).toBe(`↓ ${MINUS}3 pts vs 30 j précédents`)
    expect(contentsPointsDelta(14.2, 14)).toBe("0 pt vs 30 j précédents")
    expect([contentsPointsDelta(null, 14), contentsPointsDelta(14, null)]).toEqual(["—", "—"])
    expect(contentsPeriodLabel("2026-11-07", "2026-12-06")).toBe("30 derniers jours, du 7 nov. au 6 déc.")
  })

  it("contenus : la pastille et les phrases nomment la mesure en défaut", () => {
    expect(contentsBadge({ correctRate: 12, abandonmentRate: 50 })).toMatchObject({
      text: `12${NBSP}%`,
      label: `Bonnes réponses : 12${NBSP}%`,
      className: expect.stringContaining("bg-tint-pink"),
    })
    expect(contentsBadge({ correctRate: 70, abandonmentRate: 38 })).toMatchObject({
      text: `38${NBSP}%`,
      label: `Abandon : 38${NBSP}%`,
      className: expect.stringContaining("bg-tint-yellow"),
    })
    expect(contentsDetails({ sessions: 214, correctRate: 12, abandonmentRate: 40, lostSessions: 90 })).toBe(
      `12${NBSP}% de bonnes réponses sur 214 séances · 40${NBSP}% d'abandon sur 214 séances · 90 séances perdues`,
    )
    expect(contentsDetails({ sessions: 24, correctRate: 70, abandonmentRate: 38, lostSessions: 1 })).toBe(
      `38${NBSP}% d'abandon sur 24 séances · 1 séance perdue`,
    )
    expect(contentsDetails({ sessions: 30, correctRate: 12, abandonmentRate: 30, lostSessions: 9 })).toBe(
      `12${NBSP}% de bonnes réponses sur 30 séances · 9 séances perdues`,
    )
  })

  it("contenus : le tableau suit l'ordre du programme et ne garde que ce qui a une leçon", () => {
    expect(contentsCoverageTable(contents.coverage, contents.labels)).toEqual({
      materials: ["Maths", "SVT"],
      rows: [
        { level: "6ème", cells: ["5 / 9", "—"] },
        { level: "3ème", cells: ["10 / 12", "0 / 3"] },
      ],
    })
  })

  it("fonctionnalités : pourcentage, jours, barre et verdicts", () => {
    expect([86, 33.3, 0, null].map(featurePercent)).toEqual([`86${NBSP}%`, `33,3${NBSP}%`, `0${NBSP}%`, "—"])
    expect([5.1, 2, null].map(featureDays)).toEqual(["5,1", "2,0", "—"])
    expect([null, 33.3, 140].map(featureBarWidth)).toEqual([0, 33.3, 100])
    expect((["2026-11-07", "2026-12-06"] as const).map(dayLabel)).toEqual(["7 nov.", "6 déc."])
    expect(Object.keys(VERDICT_TONES).sort()).toEqual([...FeatureVerdict.ALL].sort())
  })
})

const contents: ContentsModel = {
  ...frame,
  from: "2026-11-07",
  to: "2026-12-06",
  totals: { exercisesDoneEnough: 1240, abandonmentRate: 16, lessonsWithoutPractice: 3 },
  previousAbandonmentRate: 14,
  rows: [{ exerciseId: "exo_1", title: "Thalès", sessions: 214, correctRate: 12, abandonmentRate: 10, lostSessions: 90 }],
  remaining: 5,
  cappedTotal: null,
  coverage: [
    { level: "6eme", material: "maths", done: 5, published: 9 },
    { level: "3eme", material: "maths", done: 10, published: 12 },
    { level: "3eme", material: "svt", done: 0, published: 3 },
  ],
  labels: {
    levels: [
      { slug: "6eme", name: "6ème" },
      { slug: "3eme", name: "3ème" },
      { slug: "tle", name: "Tle" },
    ],
    materials: [
      { slug: "maths", name: "Maths" },
      { slug: "svt", name: "SVT" },
      { slug: "philo", name: "Philo" },
    ],
  },
}

describe("morceaux communs", () => {
  it("les barres : la semaine choisie, les vacances et une phrase, sans attribut style", () => {
    const html = render(<Bars series={weeks.map((_, index) => 1980 + index * 40)} weeks={weeks} selected="2026-11-30" />)
    expect(html).toMatch(/<svg role="img" aria-label="12 semaines, de 1/)
    expect(count(html, "<rect")).toBe(12)
    expect([count(html, "fill-brand"), count(html, "fill-line"), count(html, "fill-mist")]).toEqual([1, 1, 10])
    expect(count(html, "vac.")).toBe(1)
    expect(html).not.toContain("style=")
    expect(render(<Bars series={[]} weeks={weeks} selected="2026-11-30" />)).toContain('aria-label="Pas encore de données"')
  })

  it("la variation : une flèche et un signe, un tiret sans base", () => {
    expect(text(render(<Delta current={110} previous={100} />))).toBe(`↑ +10,0${NBSP}% vs S-1`)
    expect(text(render(<Delta current={70} previous={100} />))).toBe(`↓ ${MINUS}30,0${NBSP}% vs S-1`)
    expect(text(render(<Delta current={null} previous={100} />))).toBe("—")
  })

  it("neuf onglets ; la semaine choisie suit ceux qui raisonnent en semaines", () => {
    const html = render(<CockpitTabs current="funnel" week="2026-11-16" />)
    expect([...html.matchAll(/<a [^>]*>([^<]*)<\/a>/g)].map(([, label]) => label)).toEqual([
      "Cockpit",
      "Activité",
      "Rétention",
      "Entonnoirs",
      "Établissements",
      "Fonctionnalités",
      "Contenus",
      "Utilisateurs",
      "Support et santé",
    ])
    expect(html).toMatch(/<a [^>]*aria-current="page"[^>]*>Entonnoirs</)
    expect(count(html, "aria-current")).toBe(1)
    expect(html).toContain('href="/teams/dashboard?week=2026-11-16"')
    for (const path of ["activity", "users", "health"]) expect(html).toContain(`href="/teams/dashboard/${path}"`)
    expect(render(<CockpitTabs current="cockpit" week={null} />)).toContain('href="/teams/dashboard/retention"')
  })
})

describe("les six écrans", () => {
  const dashboard: DashboardModel = {
    ...frame,
    failed: false,
    summary: {
      learners: 2418,
      previousLearners: 2277,
      series: weeks.map((_, index) => 1980 + index * 40),
      goal: { target: 2600, missing: 182 },
      growth: 4.2,
      levers: {
        activated: { value: 120, previous: 100, share: 48 },
        retention: { value: 42, previous: 45 },
        teachers: { value: 30, previous: 30 },
        classes: { value: null, previous: 12 },
      },
      movements: [{ key: "activated", direction: "up", unit: "percent", change: 20, points: null }],
      sources: [{ source: "whatsapp", count: 12 }],
      cardsActivated: 7,
    },
  }

  it("Cockpit : les chiffres de la semaine, les leviers vers leurs onglets", () => {
    const html = render(<ShowDashboard {...dashboard} askedWeek="2026-11-30" />)
    expect(text(html)).toContain(`2${NBSP}418`)
    expect(text(html)).toContain("Semaine du 30 nov.")
    expect(text(html)).toContain("WhatsApp")
    expect(html).toContain('href="/teams/dashboard/retention?population=teachers&amp;week=2026-11-30"')
    expect(html).toContain('href="/teams/dashboard/fiches"')
    expect(html).not.toContain("NaN")
  })

  it("Cockpit : une lecture en échec garde l'en-tête, les onglets et le sélecteur", () => {
    const html = render(<ShowDashboard {...frame} failed />)
    expect(html).toContain('role="alert"')
    expect(html).toContain('id="cockpit_week"')
    expect(count(html, "<option")).toBe(12)
    expect(text(html)).toContain("vacances")
    expect(text(html)).not.toContain(`2${NBSP}418`)
  })

  const retentions: RetentionsModel = {
    ...frame,
    population: "students",
    split: "level",
    segments: [
      { name: "3ème", cohorts: [{ monday: "2026-10-19", size: 1200, cells: [62.4, "holiday", 40, 19.9, 80, null] }] },
      { name: null, cohorts: [{ monday: "2026-10-19", size: 4, cells: [0, null, null, null, null, null] }] },
    ],
    hiddenSegments: 2,
    curve: { monday: "2026-10-12", rates: [60, 50, 40, 30, 20, 10] },
  }

  it("Rétention : la courbe, les cohortes, « vac. » et les cellules vides", () => {
    const html = render(<ShowRetentions {...retentions} />)
    expect(html).toContain('points="40,20 138,92 237,110 335,128 433,146 532,164 630,182"')
    expect(html).toContain('id="segment-3eme"')
    expect(html).toContain('id="segment-none"')
    expect(text(html)).toContain(`62${NBSP}%`)
    expect(text(html)).toContain("vac.")
    expect(text(html)).toContain(`1${NBSP}200`)
    expect(text(html)).not.toContain("undefined")
    expect(html).toMatch(/<option value="level" selected="">/)
  })

  it("Rétention : sans cohorte, la phrase d'attente ; les enseignants disent depuis quand", () => {
    expect(render(<ShowRetentions {...retentions} segments={[]} curve={null} />)).not.toContain("<table")
    expect(text(render(<ShowRetentions {...retentions} population="teachers" split="all" />))).toContain("9 déc. 2026")
  })

  const funnel: Extract<FunnelsModel, { population: "teachers" }>["funnel"] = {
    steps: [
      { step: "signed_up", count: 40, share: 100, conversion: null, medianDays: null },
      { step: "school_joined", count: 20, share: 50, conversion: 50, medianDays: 4 },
      { step: "classes_chosen", count: 0, share: 0, conversion: 0, medianDays: null },
    ],
    drops: [{ from: "school_joined", to: "classes_chosen", lost: 20, rate: 100 }],
    channels: [
      { channel: "whatsapp", signups: 30, activeRate: 10 },
      { channel: "inconnu.x", signups: 10, activeRate: null },
    ],
  }
  const span = { from: "2026-11-02", to: "2026-11-29" } as const

  it("Entonnoirs : les marches, les chutes et les canaux des enseignants", () => {
    const html = render(<ShowFunnels {...frame} {...span} population="teachers" funnel={funnel} />)
    expect(text(html)).toContain(`40 · 100${NBSP}%`)
    expect(html).toContain("w-1/2")
    expect(text(html)).toContain("4 j")
    expect(text(html)).toContain(`↓ ${MINUS}100${NBSP}%`)
    expect(html).toContain('id="channels"')
    expect(html).toContain('href="/teams/dashboard/funnel?population=students"')
  })

  it("Entonnoirs : une marche d'élèves sans mesure reste un tiret ; rien du tout, la phrase d'attente", () => {
    const steps = [
      { step: "visits", count: null },
      { step: "signups", count: 60 },
      { step: "first_lesson_read", count: 40 },
    ] as const
    const html = render(<ShowFunnels {...frame} {...span} population="students" steps={[...steps]} />)
    expect(text(html)).toContain("— · —")
    expect(text(html)).toContain(`40 · 67${NBSP}%`)
    expect(html).not.toContain('id="drops"')
    const empty = render(<ShowFunnels {...frame} {...span} population="students" steps={[{ step: "visits", count: 0 }]} />)
    expect(empty).not.toContain('id="funnel"')
  })

  const schools: SchoolHealthsModel = {
    ...frame,
    filter: "down",
    total: 60,
    counts: { growing: 20, stable: 30, at_risk: 10 },
    rows: [
      {
        publicId: "sch_1",
        name: "Lycée A",
        drena: null,
        learners: 1200,
        series: [10, 8, 6, 5, 4],
        status: "at_risk",
        change: -60,
        nextStep: "call_director",
        teachersActive: 2,
        teachersTotal: 9,
        classesActive: 1,
        classesTotal: 4,
      },
    ],
    remaining: 9,
    cappedTotal: null,
  }

  it("Établissements : la tendance en mots, la suite de la liste et le lien de suivi", () => {
    const html = render(<ShowSchoolHealths {...schools} />)
    expect(text(html)).toContain(`${MINUS}60${NBSP}%`)
    expect(text(html)).toContain("2 / 9")
    expect(html).toContain('href="/teams/schools/sch_1/follow-up"')
    expect(html).toContain('href="/teams/dashboard/school_health?filter=down&amp;more=1&amp;week=2026-11-30"')
    expect(html).toContain('data-status-count="at_risk"')
    expect(render(<ShowSchoolHealths {...schools} total={0} rows={[]} />)).not.toContain("data-status-count")
  })

  const features: FeaturesModel = {
    ...frame,
    population: "students",
    failed: false,
    usage: {
      base: 120,
      from: "2026-11-07",
      to: "2026-12-06",
      rows: FeatureVerdict.ALL.map((verdict, index) => ({
        feature: Feature.ALL[index] ?? "practice",
        adoption: index === 0 ? 33.3 : null,
        activeDays: 5.1,
        retention: null,
        verdict,
      })),
      doors: [{ door: "littera", count: 0 }],
    },
  }

  it("Fonctionnalités : l'adoption en barre, le verdict par son mot, l'échec sans tableau", () => {
    const html = render(<ShowFeatures {...features} />)
    for (const word of ["Cœur", "Pousser", "Améliorer", "Trop tôt"]) expect(text(html)).toContain(word)
    expect(html).toContain('width="33.3"')
    expect(html).toContain("data-doors")
    const failed = render(<ShowFeatures {...frame} population="students" failed />)
    expect(failed).toContain('role="alert"')
    expect(failed).not.toContain("<table")
  })

  it("Contenus : les exercices à corriger s'ouvrent en fenêtre, la suite garde la semaine", () => {
    const html = render(<ShowContents {...contents} />)
    expect(text(html)).toContain(`1${NBSP}240`)
    expect(text(html)).toContain("↑ +2 pts vs 30 j précédents")
    expect(html).toContain('href="/teams/exercises/exo_1/texte"')
    expect(html).toContain('href="/teams/dashboard/contents?more=1&amp;week=2026-11-30"')
    const empty = render(<ShowContents {...contents} totals={{ ...contents.totals, abandonmentRate: null }} />)
    expect(empty).not.toContain("data-kpi")
  })
})
