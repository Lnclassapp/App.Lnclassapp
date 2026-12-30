import { addDays, type CalendarDate, daysBetween, toCalendarDate } from "../../shared/calendar-date.ts"
import type { OverviewFacts, ScreenMeasure } from "../ports/overview-read-port.ts"

export type FailedJob = { readonly className: string; readonly count: number }
export type NightlyStatus = "ok" | "late" | "failed" | "unknown"
export type OverviewItem =
  | { readonly kind: "failed_jobs"; readonly className: string; readonly count: number }
  | { readonly kind: "nightly_late"; readonly days: number }
  | { readonly kind: "nightly_failed" }

const PERCENTILE = 0.95
// `disabled` et `not_configured` n'ont rien tenté.
const PUSH_ATTEMPTED = ["delivered", "retry", "failed", "gone"] as const
const PUSH_FAILED = ["retry", "failed", "gone"] as const
// Le cumul de 1 h 10 (Abidjan = UTC) n'est attendu pour la veille qu'à partir de 2 h : avant, l'avant-veille suffit.
const NIGHTLY_GRACE_MS = 2 * 3_600_000

/** Un écran classé : au moins 50 requêtes GET. */
export class OverviewScreen {
  readonly key: string
  readonly requests: number
  readonly p95: number
  readonly shareUnderBudget: number

  constructor(fields: { key: string; requests: number; p95: number; shareUnderBudget: number }) {
    this.key = fields.key
    this.requests = fields.requests
    this.p95 = fields.p95
    this.shareUnderBudget = fields.shareUnderBudget
  }

  get isWithinBudget(): boolean {
    return this.shareUnderBudget >= PERCENTILE
  }
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/**
 * Les chiffres de l'écran « Support et santé » (ADR-0155 §4.4). Un écran est « sous 1,5 s » quand 95 % au moins de ses requêtes
 * durent 1,5 s ou moins (exact : 1 500 est un seuil de l'histogramme) ; son p95 est interpolé. Une mesure absente vaut null,
 * jamais 0.
 */
export class Overview {
  static readonly SCREEN_BUDGET_MS = 1500
  static readonly PERCENTILE = PERCENTILE
  static readonly MIN_SCREEN_REQUESTS = 50
  static readonly SLOWEST_SHOWN = 5

  readonly since: Date
  readonly firstSampleAt: Date | null
  readonly requests: number
  readonly serverErrors: number
  readonly push: Readonly<Record<string, number>>
  /** Les écrans classés, le plus lent d'abord, puis le plus visité, puis par clé. */
  readonly countedScreens: readonly OverviewScreen[]
  /** Tâches en attente dans Mission Control, par classe, la plus nombreuse d'abord. */
  readonly failedJobs: readonly FailedJob[]
  readonly #now: Date
  readonly #nightlyDay: CalendarDate | null
  readonly #nightlyRunFailed: boolean | null

  constructor(facts: OverviewFacts & { now: Date; since: Date }) {
    this.since = facts.since
    this.firstSampleAt = facts.firstSampleAt
    this.requests = facts.requests
    this.serverErrors = facts.serverErrors
    this.push = facts.push
    this.countedScreens = facts.screens.flatMap(counted).sort((a, b) => b.p95 - a.p95 || b.requests - a.requests || byText(a.key, b.key))
    this.failedJobs = [...facts.failedJobs].sort((a, b) => b.count - a.count || byText(a.className, b.className))
    this.#now = facts.now
    this.#nightlyDay = facts.nightlyDay
    this.#nightlyRunFailed = facts.nightlyRunFailed
  }

  /** Au moins une requête mesurée dans la fenêtre ; sinon l'écran dit « pas encore de mesure ». */
  get isMeasured(): boolean {
    return this.requests > 0
  }

  get slowest(): readonly OverviewScreen[] {
    return this.countedScreens.slice(0, Overview.SLOWEST_SHOWN)
  }

  get withinBudgetCount(): number {
    return this.countedScreens.filter((screen) => screen.isWithinBudget).length
  }

  /** Part des écrans classés qui tiennent sous 1,5 s, de 0 à 100 ; null sans écran classé. */
  get withinBudgetPercent(): number | null {
    return percent(this.withinBudgetCount, this.countedScreens.length)
  }

  /** Part des requêtes (toutes méthodes) en erreur serveur, de 0 à 100 ; null sans requête. */
  get serverErrorPercent(): number | null {
    return percent(this.serverErrors, this.requests)
  }

  get failedJobsTotal(): number {
    return this.failedJobs.reduce((total, job) => total + job.count, 0)
  }

  get pushAttempted(): number {
    return this.#pushes(PUSH_ATTEMPTED)
  }

  get pushFailed(): number {
    return this.#pushes(PUSH_FAILED)
  }

  /** delivered / (delivered + retry + failed + gone), de 0 à 100 ; null sans envoi tenté. */
  get pushDeliveredPercent(): number | null {
    return percent(this.#pushes(["delivered"]), this.pushAttempted)
  }

  /** ok : hier agrégé, dernière exécution sans échec ; failed : à jour mais dernière exécution en échec ; unknown : rien d'agrégé. */
  get nightlyStatus(): NightlyStatus {
    const lateDays = this.nightlyLateDays
    if (lateDays === null) return "unknown"
    if (lateDays > 0) return "late"
    return this.#nightlyRunFailed ? "failed" : "ok"
  }

  /** Jours entre le jour attendu (hier) et le dernier jour agrégé, 0 si à jour ; null sans jour agrégé. */
  get nightlyLateDays(): number | null {
    if (this.#nightlyDay === null) return null
    const expectedDay = addDays(toCalendarDate(new Date(this.#now.getTime() - NIGHTLY_GRACE_MS)), -1)
    return Math.max(daysBetween(this.#nightlyDay, expectedDay), 0)
  }

  /** « À traiter » : les tâches en échec par classe, puis le cumul nocturne s'il est en retard ou en échec. */
  get toTreat(): readonly OverviewItem[] {
    const items: OverviewItem[] = this.failedJobs.map(({ className, count }) => ({ kind: "failed_jobs", className, count }))
    if (this.nightlyStatus === "late") items.push({ kind: "nightly_late", days: this.nightlyLateDays ?? 0 })
    if (this.nightlyStatus === "failed") items.push({ kind: "nightly_failed" })
    return items
  }

  #pushes(statuses: readonly string[]): number {
    return statuses.reduce((total, status) => total + (this.push[status] ?? 0), 0)
  }
}

const percent = (part: number, whole: number): number | null => (whole === 0 ? null : (part * 100) / whole)

function counted({ key, histogram }: ScreenMeasure): OverviewScreen[] {
  if (histogram.total < Overview.MIN_SCREEN_REQUESTS) return []
  const p95 = histogram.percentile(PERCENTILE)
  const shareUnderBudget = histogram.shareUnder(Overview.SCREEN_BUDGET_MS)
  return p95 === null || shareUnderBudget === null ? [] : [new OverviewScreen({ key, requests: histogram.total, p95, shareUnderBudget })]
}
