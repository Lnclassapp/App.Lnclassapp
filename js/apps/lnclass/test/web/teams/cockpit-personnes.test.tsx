import { ActivityPeriod } from "@lnclass/domain/analytics/entities/activity-period"
import type { DayActives } from "@lnclass/domain/analytics/ports/activity-read-port"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { ActivityModel, ActivityRetentionModel } from "#contracts/teams/cockpit/activities.ts"
import type { UserInterviewModel, UserListModel, UserModel, UserSheetModel, UsersModel } from "#contracts/teams/cockpit/users.ts"
import type { HealthOverviewModel } from "#contracts/teams/health/overviews.ts"
import health from "#i18n/generated/teams/health.ts"
import { GET_ACTIONS } from "#server/http/rails-routes.ts"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { ShowActivity } from "#web/screens/teams/cockpit/activities/show.tsx"
import {
  activityAverage,
  activityAxisLabels,
  activityCurveLabel,
  activityCurveMax,
  activityCurveSegments,
  activityDelta,
  activityGridlines,
  activityHourLabel,
  activityLivePoint,
  activityPeriodLabel,
  activityRatio,
  activityRetentionLabel,
  activityRetentionPoints,
  activityRetentionRate,
} from "#web/screens/teams/cockpit/activity-helper.ts"
import { UsersIndex } from "#web/screens/teams/cockpit/users/index.tsx"
import { ShowUser } from "#web/screens/teams/cockpit/users/show.tsx"
import {
  userApp,
  userDuration,
  userLastActive,
  userPhone,
  userPlace,
  userSignedUp,
  userSubtitle,
  userTel,
  userWhatsappUrl,
} from "#web/screens/teams/cockpit/users-helper.ts"
import { dayLabel, MINUS, NBSP } from "#web/screens/teams/cockpit-helper.ts"
import { ShowHealth } from "#web/screens/teams/health/overviews/show.tsx"
import {
  healthDay,
  healthDuration,
  healthErrorPercent,
  healthNightlyValue,
  healthPercent,
  healthScreenLabel,
} from "#web/screens/teams/health/overviews-helper.ts"

// Remplacé par vite dans l'application.
vi.stubGlobal("__ASSETS_VERSION__", "test")

const viewer = { name: "Aya Koné", role: "team" as const, detail: null, avatarUrl: null, publicId: null, about: null }
const render = (screen: ReactNode): string =>
  renderToStaticMarkup(
    <ShellContext value={{ shell: { ...EMPTY_SHELL, user: viewer }, theme: null, path: "/teams" }}>{screen}</ShellContext>,
  )
/** Le texte lu, sans balise. */
const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, "")
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&amp;", "&")
const count = (html: string, piece: string): number => html.split(piece).length - 1

const TODAY: CalendarDate = "2026-12-10"
const day = (offset: number): CalendarDate => addDays(TODAY, offset)
const same = (date: CalendarDate, value: number): DayActives => ({ day: date, dau: value, wau: value, mau: value })
const ratesOf = (known: Readonly<Record<number, number>>) => Array.from({ length: 30 }, (_, index) => known[index + 1] ?? null)

describe("mise en forme de l'activité", () => {
  const label = (period: string, from?: string, to?: string) =>
    activityPeriodLabel(ActivityPeriod.fromParams({ period, from, to, today: TODAY }))

  it("un jour, une heure et une période", () => {
    expect([dayLabel("2026-12-09"), activityHourLabel(14)]).toEqual(["9 déc.", "14 h"])
    expect([label("30d"), label("today")]).toEqual(["30 derniers jours", "Aujourd'hui"])
    expect(label("custom", "2026-12-01", "2026-12-09")).toBe("du 1 déc. au 9 déc.")
    expect(label("custom", "2025-12-01", "2026-12-01")).toBe("du 1 déc. 2025 au 1 déc. 2026")
  })

  it("la variation, le ratio et la moyenne ; un tiret sans mesure", () => {
    expect([activityDelta(112, 100), activityDelta(97, 100), activityDelta(100, 100)]).toEqual([
      `↑ +12${NBSP}%`,
      `↓ ${MINUS}3${NBSP}%`,
      `→ 0${NBSP}%`,
    ])
    expect([activityDelta(5, null), activityDelta(5, 0), activityDelta(null, 5)]).toEqual(["—", "—", "—"])
    expect([18.43, null].map(activityRatio)).toEqual([`18,4${NBSP}%`, "—"])
    expect([1209.6, null].map(activityAverage)).toEqual([`1${NBSP}210`, "—"])
  })

  it("l'échelle s'arrête à un nombre rond et se gradue en quatre", () => {
    const low = [{ day: TODAY, dau: 3, wau: 7, mau: 9 }]
    expect([activityCurveMax(low, null), activityCurveMax([], null), activityCurveMax(low, 56)]).toEqual([10, 10, 60])
    expect(activityCurveMax([{ day: TODAY, dau: 1, wau: 1, mau: 1480 }], null)).toBe(1500)
    expect(activityGridlines(10).map(({ value, y }) => [value, y])).toEqual([
      [10, 20],
      [7, 80],
      [3, 140],
      [0, 200],
    ])
  })

  it("un jour manquant coupe la ligne ; un jour seul est à gauche", () => {
    const days = [-4, -3, -2, -1].map(day)
    const series = [same(day(-4), 5), same(day(-3), 10), same(day(-1), 0)]
    expect(activityCurveSegments({ days, series, measure: "dau", max: 10 })).toEqual(["40,110 237,20", "630,200"])
    expect(activityCurveSegments({ days, series: [], measure: "dau", max: 10 })).toEqual([])
    expect(activityCurveSegments({ days: [TODAY], series: [same(TODAY, 5)], measure: "dau", max: 10 })).toEqual(["40,110"])
  })

  it("le jour en cours, l'axe et la phrase de la courbe", () => {
    expect(activityLivePoint([-2, -1, 0].map(day), 5, 10)).toEqual({ x: 630, y: 110 })
    expect(activityLivePoint([-2, -1, 0].map(day), null, 10)).toBeNull()
    expect(activityAxisLabels([-4, -3, -2, -1, 0].map(day))).toEqual([
      { x: 40, label: "6 déc." },
      { x: 335, label: "8 déc." },
      { x: 630, label: "10 déc." },
    ])
    const label = activityCurveLabel(
      [
        { day: day(-2), dau: 1210, wau: 3000, mau: 5000 },
        { day: day(-1), dau: 1480, wau: 3100, mau: 5200 },
      ],
      30,
    )
    expect(label).toContain(`DAU sur 30 jours, de 1${NBSP}210 à 1${NBSP}480`)
    expect(label).toContain(`WAU de 3${NBSP}000 à 3${NBSP}100`)
    expect(label).toContain(`MAU de 5${NBSP}000 à 5${NBSP}200`)
  })

  it("la rétention : taux, courbe et phrase", () => {
    const cohort = { from: "2026-11-03", to: "2026-11-09" } as const
    const retention = (population: ActivityRetentionModel["population"], known: Readonly<Record<number, number>>) =>
      activityRetentionLabel({ population, size: 214, rates: ratesOf(known) }, cohort)
    expect([41.6, 0, null].map(activityRetentionRate)).toEqual([`42${NBSP}%`, `0${NBSP}%`, "—"])
    expect(activityRetentionPoints(ratesOf({ 1: 50, 2: 50 }))).toBe("40,20 60,110 79,110")
    expect(activityRetentionPoints(ratesOf({}))).toBe("40,20")
    expect(retention("students", { 1: 42, 7: 18.4, 30: 9 })).toBe(
      `Rétention des élèves inscrits du 3 nov. au 9 nov. : J1 42${NBSP}%, J7 18${NBSP}%, J30 9${NBSP}%`,
    )
    expect(retention("teachers", {})).toBe("Rétention des enseignants inscrits du 3 nov. au 9 nov. : aucun jour atteint pour l'instant")
  })
})

const usage: UserSheetModel["usage"] = {
  publicId: "U1",
  firstName: "Awa",
  lastName: "Traoré",
  role: "student",
  contact: "0701020304",
  schoolName: "Lycée X",
  classroomName: "3ème A",
  otherSchoolsCount: 0,
  signedUpOn: "2026-12-01",
  lastActiveOn: day(-1),
  lastActiveBeyondWindow: false,
  activeDays30: 7,
  exercisesCompleted: 12,
  seconds7: 2700,
  seconds30: 5400,
  app: "android",
  originSource: "whatsapp",
  originCampaign: "rentree",
}

describe("mise en forme des utilisateurs", () => {
  const lastActive = (lastActiveOn: CalendarDate | null, lastActiveBeyondWindow = false) =>
    userLastActive({ lastActiveOn, lastActiveBeyondWindow }, TODAY)

  it("le numéro et les durées", () => {
    expect(["0701020304", null].map(userPhone)).toEqual(["07 01 02 03 04", "—"])
    expect(userTel("0701020304")).toBe("tel:+2250701020304")
    expect([0, 2700, 5400, 3900, 43_200, null].map(userDuration)).toEqual(["0 min", "45 min", "1 h 30", "1 h 05", "12 h", "—"])
  })

  it("le dernier jour actif et la date d'inscription", () => {
    expect([lastActive(TODAY), lastActive(day(-1)), lastActive(day(-7)), lastActive(day(-120), true), lastActive(null)]).toEqual([
      "aujourd'hui",
      "hier",
      "3 déc.",
      "plus de 90 j",
      "—",
    ])
    expect([userSignedUp("2026-12-01", TODAY), userSignedUp("2025-12-01", TODAY)]).toEqual(["1 déc.", "1 déc. 2025"])
  })

  it("le lieu, l'application et le sous-titre", () => {
    const teacher = { schoolName: "Lycée X", classroomName: null, otherSchoolsCount: 1 }
    expect(userPlace(usage)).toBe("Lycée X · 3ème A")
    expect(userPlace(teacher)).toBe("Lycée X + 1")
    expect(userPlace({ ...teacher, otherSchoolsCount: 0 })).toBe("Lycée X")
    expect(userPlace({ ...teacher, schoolName: null })).toBe("—")
    expect([userApp({ app: "android" }), userApp({ app: "pwa" }), userApp({ app: null })]).toEqual(["Android", "Installée", "—"])
    expect(userSubtitle({ ...usage, schoolName: null, classroomName: null }, TODAY).split(" · ")).toHaveLength(2)
  })

  it("l'invitation tutoie l'élève et vouvoie l'adulte", () => {
    const message = (role: "student" | "teacher") =>
      new URL(userWhatsappUrl({ ...usage, role }, "0701020304", "Aya")).searchParams.get("text")
    expect(userWhatsappUrl(usage, "0701020304", "Aya")).toContain("2250701020304")
    expect(message("student")).toMatch(/Awa/)
    expect(message("student")).not.toContain("Traoré")
    expect(message("teacher")).toContain("Awa Traoré")
    expect(message("teacher")).toContain("vous")
  })
})

describe("mise en forme de la santé", () => {
  it("pourcentages, erreurs, durées et jour", () => {
    expect([91.6, 0, null].map(healthPercent)).toEqual([`92${NBSP}%`, `0${NBSP}%`, "—"])
    expect([healthErrorPercent(0.31, 3), healthErrorPercent(2, 20), healthErrorPercent(0.02, 1)]).toEqual([
      `0,3${NBSP}%`,
      `2${NBSP}%`,
      `< 0,1${NBSP}%`,
    ])
    expect([healthErrorPercent(0, 0), healthErrorPercent(null, 0)]).toEqual([`0${NBSP}%`, "—"])
    expect([95.4, 999, 1000, 3400].map(healthDuration)).toEqual([`95${NBSP}ms`, `999${NBSP}ms`, `1,0${NBSP}s`, `3,4${NBSP}s`])
    expect(["2026-12-04T08:00:00Z", "2026-11-20T23:00:00Z"].map(healthDay)).toEqual(["4 déc.", "20 nov."])
  })

  it("un écran se lit par son nom, sinon par sa route, jamais comme une clé", () => {
    expect(healthScreenLabel("catalog/courses#show")).toBe("Fiche de cours")
    for (const key of ["teams/cockpit/contents#show", "a.b#c", "<script>#x"]) expect(healthScreenLabel(key)).toBe(key)
  })

  it("chaque nom d'écran est celui d'une route lue en GET, et aucun ne dit « leçon »", () => {
    const { routes, overviews } = health.teams.health
    const labels = Object.entries(routes).flatMap(([controller, actions]) =>
      Object.keys(actions).map((action) => `${controller}#${action}`),
    )
    expect(labels.length).toBeGreaterThanOrEqual(20)
    expect(labels.filter((label) => !GET_ACTIONS.has(label))).toEqual([])
    expect(JSON.stringify([routes, overviews])).not.toMatch(/leçon/i)
  })

  it("le cumul de la nuit : OK, le retard, l'échec ou un tiret", () => {
    const value = (nightlyStatus: "ok" | "late" | "failed" | "unknown", nightlyLateDays: number | null = null) =>
      healthNightlyValue({ nightlyStatus, nightlyLateDays })
    expect([value("ok"), value("late", 1), value("late", 3), value("failed"), value("unknown")]).toEqual([
      "OK",
      "Retard de 1 jour",
      "Retard de 3 jours",
      "Dernière exécution en échec",
      "—",
    ])
  })
})

describe("écran Activité", () => {
  const model: ActivityModel = {
    askedWeek: null,
    now: "2026-12-10T14:20:00Z",
    query: { school: "sch_1", period: "7d" },
    role: "all",
    allDays: false,
    period: { preset: "7d", from: day(-6), to: TODAY, clampedFrom: null },
    cohort: { from: "2026-11-03", to: "2026-11-09" },
    failed: false,
    frame: { firstDay: "2026-11-30", rolledThrough: day(-1), schools: [{ publicId: "sch_1", name: "Lycée A" }], school: "sch_1" },
    today: { hour: 14, tiles: [{ key: "students", value: 2, yesterday: 5, lastWeek: null }] },
    actives: {
      series: [-6, -5, -4, -3, -2, -1].map((offset) => ({ day: day(offset), dau: 20 - offset, wau: 51, mau: 1010 })),
      liveDau: 2,
      dauAverage: 23.5,
      wau: 51,
      mau: 1010,
      ratio: 24.8,
      lastDay: day(-1),
    },
    retention: { population: "students", size: 1214, rates: ratesOf({ 1: 42, 7: 18.4 }) },
  }

  it("les trois blocs, les filtres et les liens qui gardent la recherche", () => {
    const html = render(<ShowActivity {...model} />)
    const read = text(html)
    expect(read).toContain("Hier à 14 h : 5")
    expect(read).toContain(`↓ ${MINUS}60${NBSP}%`)
    expect(read).toContain(`24,8${NBSP}%`)
    expect(read).toContain(`1${NBSP}010`)
    expect(read).toContain(`42${NBSP}%`)
    expect(read).toContain(`1${NBSP}214`)
    expect(html).toMatch(/<option value="sch_1" selected="">Lycée A</)
    expect(html).toContain('href="/teams/dashboard/activity?period=7d&amp;population=teachers&amp;school=sch_1"')
    expect(html).not.toContain('role="alert"')
    expect(html).not.toMatch(/NaN|undefined/)
  })

  it("chaque bloc dit son erreur, sans éteindre les autres", () => {
    const one = render(<ShowActivity {...model} failed actives={null} />)
    expect(count(one, 'role="alert"')).toBe(1)
    expect(text(one)).toContain("Hier à 14 h : 5")
    const all = render(<ShowActivity {...model} failed frame={null} today={null} actives={null} retention={null} />)
    expect(count(all, 'role="alert"')).toBe(4)
    expect(all).toContain('aria-current="page"')
    expect(all).not.toContain('class="mt-1 font-display text-3xl')
  })

  it("un jour seul n'a pas de courbe ; sans mesure ni cohorte, une phrase", () => {
    const single = render(
      <ShowActivity
        {...model}
        period={{ preset: "today", from: TODAY, to: TODAY, clampedFrom: null }}
        retention={{ population: "teachers", size: 0, rates: ratesOf({}) }}
      />,
    )
    expect(single).not.toContain("<polyline")
    const never = { series: [], liveDau: null, dauAverage: null, wau: null, mau: null, ratio: null, lastDay: null }
    expect(render(<ShowActivity {...model} actives={never} />)).not.toContain("24,8")
  })
})

describe("écran Utilisateurs", () => {
  const list: UserListModel = {
    rows: [
      { ...usage, interviewState: "contacted" },
      { ...usage, publicId: "U2", contact: null, seconds7: null, originSource: null, interviewState: "none" },
    ],
    total: 1251,
    page: 2,
    pages: 26,
    measuredSince: "2026-12-05",
    schools: [{ publicId: "sch_1", name: "Lycée X" }],
    classrooms: [{ publicId: "cls_1", name: "3ème A" }],
  }
  const model: Extract<UsersModel, { failed: false }> = {
    askedWeek: null,
    today: TODAY,
    role: "students",
    filters: { school: "sch_1", classroom: null, segment: null, app: null },
    failed: false,
    list,
    callList: {
      weekMonday: "2026-12-07",
      entries: [{ publicId: "U1", firstName: "Awa", lastName: "Traoré", role: "student", schoolName: "Lycée X", reason: "heavy" }],
    },
  }
  const none = { school: null, classroom: null, segment: null, app: null }

  it("la liste, les filtres, la carte d'appel et la pagination", () => {
    const html = render(<UsersIndex {...model} />)
    const read = text(html)
    expect(read).toContain(`1${NBSP}251`)
    expect(read).toContain("07 01 02 03 04")
    expect(read).toContain("5 déc.")
    expect(read).toContain("rentree")
    expect(html).toContain('href="tel:+2250701020304"')
    expect(html).toContain('id="users_classroom"')
    expect(html).toContain('id="call-list-title"')
    expect(html).toMatch(/rel="prev"[^>]* href="\/teams\/dashboard\/users\?page=1&amp;role=students&amp;school=sch_1"/)
    expect(html).toMatch(/rel="next"[^>]* href="\/teams\/dashboard\/users\?page=3&amp;role=students&amp;school=sch_1"/)
    // Le numéro ne paraît jamais dans une adresse de l'application.
    expect(html).not.toMatch(/href="\/[^"]*0701020304/)
  })

  it("personne à appeler : pas de carte ; la classe n'est choisie que pour un élève d'un établissement", () => {
    const html = render(<UsersIndex {...{ ...model, role: "teachers", callList: { weekMonday: "2026-12-07", entries: [] } }} />)
    expect(html).not.toContain('id="call-list-title"')
    expect(html).not.toContain('id="users_classroom"')
    expect(render(<UsersIndex {...model} filters={none} />)).not.toContain('id="users_classroom"')
  })

  it("une liste vide propose d'effacer les filtres seulement s'il y en a", () => {
    const empty = { ...list, rows: [], total: 0, page: 1, pages: 1 }
    const clear = 'href="/teams/dashboard/users?role=students" class="inline-flex min-h-tap items-center text-sm text-brand underline'
    expect(count(render(<UsersIndex {...model} list={empty} />), "text-brand underline")).toBe(2)
    expect(render(<UsersIndex {...model} list={empty} filters={none} />)).not.toContain(clear)
  })

  it("une lecture en échec garde l'en-tête, les rôles et les filtres", () => {
    const { callList: _, ...frame } = model
    const html = render(<UsersIndex {...frame} failed list={null} />)
    expect(html).toContain('role="alert"')
    expect(html).toContain('id="users_school"')
    expect(html).not.toContain("<table")
  })

  const interview: UserInterviewModel = {
    state: "contacted",
    notes: "Rappeler lundi",
    contactedAt: "2026-12-09T09:00:00.000Z",
    interviewedAt: null,
    updatedAt: "2026-12-09T14:05:00.000Z",
  }
  const sheet: Extract<UserModel, { failed: false }> = {
    askedWeek: null,
    today: TODAY,
    failed: false,
    usage,
    interview,
    editorName: "Aya",
    viewerName: "Aya",
    events: [{ key: "exercise_completed", at: "2026-12-09T14:05:00.000Z" }],
  }

  it("la fiche : contact, chiffres, entretien et dernières actions", () => {
    const html = render(<ShowUser {...sheet} />)
    const read = text(html)
    expect(html).toContain('href="/teams/dashboard/users?role=students"')
    expect(html).toMatch(/target="_blank" rel="noopener noreferrer"/)
    expect(read).toContain("whatsapp · rentree")
    expect(read).toContain("Contacté le 9 déc.")
    expect(read).toContain("9 déc. · 14 h 05")
    expect(html).toContain('action="/teams/dashboard/users/U1/interview"')
    expect(html).toContain('name="version" value="2026-12-09T14:05:00.000Z"')
    expect(html).toContain("Rappeler lundi</textarea>")
    expect([...html.matchAll(/ value="(\w+)"[^>]* name="step"/g)].map(([, step]) => step)).toEqual(["interviewed", "notes"])
  })

  it("la fiche d'un adulte sans numéro ni entretien", () => {
    const teacher = {
      ...usage,
      role: "teacher" as const,
      contact: null,
      exercisesCompleted: null,
      originSource: null,
      originCampaign: null,
    }
    const html = render(<ShowUser {...sheet} usage={teacher} interview={null} editorName={null} events={[]} />)
    expect(html).not.toContain("wa.me")
    expect(html).not.toContain("tel:")
    expect(text(html)).toContain("Pas encore contacté")
    expect(count(html, "<dt")).toBe(6)
    expect([...html.matchAll(/ value="(\w+)"[^>]* name="step"/g)].map(([, step]) => step)).toEqual(["contacted", "interviewed", "notes"])
    const done = render(
      <ShowUser {...sheet} interview={{ ...interview, state: "interviewed", interviewedAt: "2026-12-10T08:00:00.000Z" }} />,
    )
    expect([...done.matchAll(/ value="(\w+)"[^>]* name="step"/g)].map(([, step]) => step)).toEqual(["notes"])
  })

  it("une fiche illisible garde l'en-tête et les onglets", () => {
    const html = render(<ShowUser askedWeek={null} today={TODAY} failed />)
    expect(html).toContain('role="alert"')
    expect(html).toContain('aria-current="page"')
    expect(html).not.toContain('id="interview"')
  })
})

describe("écran Support et santé", () => {
  const model: Extract<HealthOverviewModel, { failed: false }> = {
    askedWeek: null,
    failed: false,
    firstSampleAt: "2026-12-04T08:00:00Z",
    isMeasured: true,
    withinBudgetPercent: 50,
    withinBudgetCount: 1,
    countedScreens: 2,
    serverErrorPercent: 0.02,
    serverErrors: 1,
    failedJobsTotal: 3,
    pushDeliveredPercent: 90,
    pushFailed: 1,
    pushAttempted: 10,
    nightlyStatus: "late",
    nightlyLateDays: 2,
    slowest: [
      { key: "catalog/courses#show", requests: 1200, p95: 3400, shareUnderBudget: 0.4, isWithinBudget: false },
      { key: "assessment/practice#show", requests: 40, p95: 800, shareUnderBudget: 1, isWithinBudget: true },
    ],
    toTreat: [
      { kind: "failed_jobs", className: "Catalog::ImportJob", count: 3 },
      { kind: "nightly_late", days: 2 },
      { kind: "nightly_failed" },
    ],
  }

  it("les tuiles, les écrans les plus lents et ce qui est à traiter", () => {
    const html = render(<ShowHealth {...model} />)
    const read = text(html)
    expect([...html.matchAll(/data-tile="(\w+)"/g)].map(([, name]) => name)).toEqual(["screens", "errors", "jobs", "push", "nightly"])
    expect(read).toContain(`< 0,1${NBSP}%`)
    expect(read).toContain("Retard de 2 jours")
    expect(read).toContain("Fiche de cours")
    expect(read).toContain(`3,4${NBSP}s`)
    expect(read).toContain(`1${NBSP}200`)
    expect(read).toContain("Catalog::ImportJob")
    // L'écran des tâches en échec n'est pas porté : aucun lien n'y mène.
    expect(html).not.toContain("/teams/jobs")
    expect(html).not.toContain("data-empty")
  })

  it("sans mesure, un tiret et jamais 0 %", () => {
    const html = render(
      <ShowHealth
        {...model}
        firstSampleAt={null}
        isMeasured={false}
        withinBudgetPercent={null}
        serverErrorPercent={null}
        pushDeliveredPercent={null}
        nightlyStatus="unknown"
        nightlyLateDays={null}
        failedJobsTotal={0}
        slowest={[]}
        toTreat={[]}
      />,
    )
    expect(html).toContain("data-empty")
    expect(html).toContain("data-slowest-empty")
    expect(text(html)).not.toMatch(/\d\s%/)
  })

  it("une lecture en échec garde l'en-tête, les onglets et la phrase de décision", () => {
    const html = render(<ShowHealth askedWeek={null} failed />)
    expect(html).toContain('role="alert"')
    expect(html).toContain('aria-current="page"')
    expect(html).not.toContain("data-tile")
  })
})
