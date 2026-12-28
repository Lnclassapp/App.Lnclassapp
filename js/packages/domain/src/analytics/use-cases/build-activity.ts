import type { Actor } from "../../identity/entities/actor.ts"
import { addDays, type CalendarDate, toCalendarDate } from "../../shared/calendar-date.ts"
import { type Result, success } from "../../shared/result.ts"
import type { ActivityCohort } from "../entities/activity-cohort.ts"
import type { ActivityPeriod } from "../entities/activity-period.ts"
import { type ActivityRole, ActivityRules } from "../entities/activity-rules.ts"
import type { ReadCockpitPolicy } from "../policies/read-cockpit-policy.ts"
import type { ActivityPopulation, ActivityReadPort, DayActives, DayCounts, SchoolOption } from "../ports/activity-read-port.ts"

const SCHOOLS_WINDOW_DAYS = 90
const ALL = "all"
const POPULATIONS = ["students", "teachers"] as const satisfies readonly ActivityPopulation[]
/** Les tuiles d'Aujourd'hui, dans l'ordre de l'écran, et les rôles pour lesquels chacune se montre. */
const TILES: readonly (readonly [key: keyof DayCounts, roles: readonly ActivityRole[]])[] = [
  ["students", ["student"]],
  ["teachers", ["teacher"]],
  ["schoolAdmins", ["school_admin"]],
  ["signups", ["student", "teacher"]],
  ["exercises", ["student"]],
]

export type BuildActivityFrame = {
  readonly firstDay: CalendarDate | null
  readonly rolledThrough: CalendarDate | null
  readonly schools: readonly SchoolOption[]
  readonly schoolId: number | null
}
/** yesterday, lastWeek : null si le jour n'est pas agrégé, jamais 0. */
export type BuildActivityTile = {
  readonly key: keyof DayCounts
  readonly value: number
  readonly yesterday: number | null
  readonly lastWeek: number | null
}
export type BuildActivityToday = { readonly hour: number; readonly tiles: readonly BuildActivityTile[] }
/** series : les jours clos agrégés ; liveDau : DAU du jour en cours s'il est dans la période. */
export type BuildActivityPeriod = {
  readonly series: readonly DayActives[]
  readonly liveDau: number | null
  readonly dauAverage: number | null
  readonly wau: number | null
  readonly mau: number | null
  readonly ratio: number | null
  readonly lastDay: CalendarDate | null
}
/** rates : { 1..30 → pourcentage }, null si la cohorte n'a pas atteint ce jour ou est vide : jamais 0 % sans mesure. */
export type BuildActivityRetention = {
  readonly population: ActivityPopulation
  readonly cohort: ActivityCohort
  readonly size: number
  readonly rates: ReadonlyMap<number, number | null>
}

type Scope = { actor: Actor | null; schoolId: number | null }

const rolesFor = (role: string): readonly ActivityRole[] => {
  const known = ActivityRules.ROLES.find((candidate) => candidate === role)
  return known ? [known] : ActivityRules.ROLES
}

/** L'onglet « Activité » du Cockpit : un appel par bloc, pour qu'un échec n'éteigne que lui. */
export class BuildActivity {
  static readonly ALL = ALL
  static readonly POPULATIONS = POPULATIONS

  readonly #activity: ActivityReadPort
  readonly #policy: ReadCockpitPolicy
  readonly #todayCounts = new Map<string, DayCounts>()

  constructor({ activity, policy }: { activity: ActivityReadPort; policy: ReadCockpitPolicy }) {
    this.#activity = activity
    this.#policy = policy
  }

  /** Les repères ; un établissement inconnu ou mal formé donne schoolId null (tous). */
  async frame(input: { actor: Actor | null; today: CalendarDate; schoolPublicId: string | null }): Promise<Result<BuildActivityFrame>> {
    const allowed = this.#policy.call(input)
    if (!allowed.ok) return allowed

    const schoolId = input.schoolPublicId === null ? null : await this.#activity.schoolIdFor({ publicId: input.schoolPublicId })
    return success({
      firstDay: await this.#activity.firstRolledDay(),
      rolledThrough: await this.#activity.rolledThrough(),
      schools: await this.#activity.activeSchools({ since: addDays(input.today, 1 - SCHOOLS_WINDOW_DAYS) }),
      schoolId,
    })
  }

  /** Aujourd'hui, avec hier et J-7 à la même heure ; role : « all » ou un rôle d'ActivityRules.ROLES (tout autre texte vaut « all »). */
  async today({ actor, now, role, schoolId }: Scope & { now: Date; role: string }): Promise<Result<BuildActivityToday>> {
    const allowed = this.#policy.call({ actor })
    if (!allowed.ok) return allowed

    const day = toCalendarDate(now)
    const hour = now.getUTCHours()
    const counts = await this.#countsOf(day, schoolId)
    const yesterday = await this.#activity.countsAtHour({ day: addDays(day, -1), hour, schoolId })
    const lastWeek = await this.#activity.countsAtHour({ day: addDays(day, -7), hour, schoolId })
    const shown = rolesFor(role)
    const tiles = TILES.filter(([, roles]) => roles.some((candidate) => shown.includes(candidate))).map(([key]) => ({
      key,
      value: counts[key],
      yesterday: yesterday?.[key] ?? null,
      lastWeek: lastWeek?.[key] ?? null,
    }))
    return success({ hour, tiles })
  }

  /** Les actifs sur la période. */
  async period(input: Scope & { period: ActivityPeriod; today: CalendarDate; role: string }): Promise<Result<BuildActivityPeriod>> {
    const { period, today, schoolId } = input
    const allowed = this.#policy.call(input)
    if (!allowed.ok) return allowed

    const roles = rolesFor(input.role)
    if (period.includesToday && period.days.length === 1) return success(await this.#oneDayToday(roles, today, schoolId))

    const days = await this.#activity.dailyActives({ from: period.from, to: period.to, roles, schoolId })
    const series = days.filter(({ day }) => day < today)
    const liveDau = period.includesToday ? await this.#liveDau(today, roles, schoolId) : null
    const last = series.at(-1)
    const dauAverage = series.length > 0 ? series.reduce((sum, { dau }) => sum + dau, 0) / series.length : null
    const ratio = dauAverage !== null && last && last.mau > 0 ? (dauAverage * 100) / last.mau : null
    return success({ series, liveDau, dauAverage, wau: last?.wau ?? null, mau: last?.mau ?? null, ratio, lastDay: last?.day ?? null })
  }

  /** La rétention à J+n ; population : « students » ou « teachers » (tout autre texte vaut « students »). */
  async retention(
    input: Scope & { population: string | null; cohort: ActivityCohort; rolledThrough: CalendarDate | null },
  ): Promise<Result<BuildActivityRetention>> {
    const { cohort, schoolId, rolledThrough } = input
    const allowed = this.#policy.call(input)
    if (!allowed.ok) return allowed

    const population = POPULATIONS.find((known) => known === input.population) ?? POPULATIONS[0]
    const { size, returns } = await this.#activity.cohortReturns({ population, from: cohort.from, to: cohort.to, schoolId })
    const rate = (step: number, count: number) => (size > 0 && cohort.isReached(step, { rolledThrough }) ? (count * 100) / size : null)
    return success({ population, cohort, size, rates: new Map([...returns].map(([step, count]) => [step, rate(step, count)])) })
  }

  /** « Aujourd'hui » seul : aucun jour clos à moyenner, donc le DAU est en direct ; WAU et MAU sont ceux de la veille. */
  async #oneDayToday(roles: readonly ActivityRole[], today: CalendarDate, schoolId: number | null): Promise<BuildActivityPeriod> {
    const live = await this.#liveDau(today, roles, schoolId)
    const eve = addDays(today, -1)
    const last = (await this.#activity.dailyActives({ from: eve, to: eve, roles, schoolId })).at(-1)
    const ratio = last && last.mau > 0 ? (live * 100) / last.mau : null
    return {
      series: [],
      liveDau: live,
      dauAverage: live,
      wau: last?.wau ?? null,
      mau: last?.mau ?? null,
      ratio,
      lastDay: last?.day ?? null,
    }
  }

  /** Le journal du jour se lit une fois par page : Aujourd'hui et Actifs partagent la lecture (budget de requêtes). */
  async #countsOf(day: CalendarDate, schoolId: number | null): Promise<DayCounts> {
    const key = `${day}:${schoolId}`
    const counts = this.#todayCounts.get(key) ?? (await this.#activity.todayCounts({ day, schoolId }))
    this.#todayCounts.set(key, counts)
    return counts
  }

  async #liveDau(today: CalendarDate, roles: readonly ActivityRole[], schoolId: number | null): Promise<number> {
    const counts = await this.#countsOf(today, schoolId)
    const byRole = { student: counts.students, teacher: counts.teachers, school_admin: counts.schoolAdmins }
    return roles.reduce((sum, role) => sum + byRole[role], 0)
  }
}
