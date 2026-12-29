import type { ActivityPeriod } from "@lnclass/domain/analytics/entities/activity-period"
import { ActivityRules } from "@lnclass/domain/analytics/entities/activity-rules"
import type { DayActives } from "@lnclass/domain/analytics/ports/activity-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { ActivityRetentionModel, DayRange } from "#contracts/teams/cockpit/activities.ts"
import activity from "#i18n/generated/teams/cockpit/activity.ts"
import { roundHalfUp, scope } from "#i18n/index.ts"
import { cockpitNumber, DASH, dayLabel, MINUS, NBSP, oneDecimal } from "../cockpit-helper.ts"
import { curveX, curveY } from "./retentions-helper.ts"

const t = scope(activity, "teams.cockpit.activities.shared")

/** Géométrie de la courbe : viewBox 640 × 220. */
const CURVE = { left: 40, right: 630, top: 20, bottom: 200 } as const
const MIN_SCALE = 10
export type ActivityMeasure = "dau" | "wau" | "mau"

/** « 14 h » */
export const activityHourLabel = (hour: number): string => t(".hour", { hour })

/** « 30 derniers jours », « du 1 déc. au 9 déc. » ; une plage sur deux années dit l'année de chaque bout. */
export function activityPeriodLabel({ preset, labelKey, from, to }: ActivityPeriod): string {
  if (preset !== "custom") return t.dynamic(`.${labelKey}`)
  const isOneYear = from.slice(0, 4) === to.slice(0, 4)
  const label = (day: CalendarDate) => (isOneYear ? dayLabel(day) : `${dayLabel(day)} ${day.slice(0, 4)}`)
  return t(".custom_range", { from: label(from), to: label(to) })
}

/** « ↑ +12 % », « ↓ −3 % », « → 0 % » ; « — » sans mesure à comparer, jamais une variation depuis zéro. */
export function activityDelta(current: number | null, previous: number | null): string {
  if (current === null || previous === null || previous === 0) return DASH
  const change = roundHalfUp(((current - previous) * 100) / previous)
  const sign = change > 0 ? "↑ +" : change < 0 ? `↓ ${MINUS}` : "→ "
  return `${sign}${Math.abs(change)}${NBSP}%`
}

/** « 18,4 % » */
export const activityRatio = (value: number | null): string => (value === null ? DASH : `${oneDecimal(value)}${NBSP}%`)

export const activityAverage = (value: number | null): string => (value === null ? DASH : cockpitNumber(roundHalfUp(value)))

/** La plus haute valeur, arrondie au multiple de 5 × 10^(chiffres − 2) au-dessus (10 au moins) : des graduations lisibles. */
export function activityCurveMax(series: readonly DayActives[], live: number | null): number {
  const top = Math.max(live ?? 0, ...series.flatMap(({ dau, wau, mau }) => [dau, wau, mau]))
  if (top <= MIN_SCALE) return MIN_SCALE
  const unit = 5 * 10 ** (String(top).length - 2)
  return Math.ceil(top / unit) * unit
}

/** Le sommet, deux tiers, un tiers et zéro. */
export const activityGridlines = (max: number): { value: number; y: number }[] => [
  { value: max, y: CURVE.top },
  { value: roundHalfUp((max * 2) / 3), y: 80 },
  { value: roundHalfUp(max / 3), y: 140 },
  { value: 0, y: CURVE.bottom },
]

const xAt = (index: number, count: number): number =>
  count < 2 ? CURVE.left : roundHalfUp(CURVE.left + (index * (CURVE.right - CURVE.left)) / (count - 1))
const yAt = (value: number, max: number): number => roundHalfUp(CURVE.bottom - (value * (CURVE.bottom - CURVE.top)) / max)

type SegmentsInput = { days: readonly CalendarDate[]; series: readonly DayActives[]; measure: ActivityMeasure; max: number }

/** Une ligne par suite de jours mesurés : un jour manquant la coupe. */
export function activityCurveSegments({ days, series, measure, max }: SegmentsInput): string[] {
  const byDay = new Map(series.map((row) => [row.day, row[measure]]))
  const runs: string[][] = [[]]
  for (const [index, day] of days.entries()) {
    const value = byDay.get(day)
    if (value === undefined) runs.push([])
    else runs.at(-1)?.push(`${xAt(index, days.length)},${yAt(value, max)}`)
  }
  return runs.filter((run) => run.length > 0).map((run) => run.join(" "))
}

/** Le jour en cours sur la série DAU ; null s'il n'est pas dans la période. */
export const activityLivePoint = (days: readonly CalendarDate[], live: number | null, max: number): { x: number; y: number } | null =>
  live === null ? null : { x: xAt(days.length - 1, days.length), y: yAt(live, max) }

/** Le premier, celui du milieu et le dernier jour, sous l'axe. */
export function activityAxisLabels(days: readonly CalendarDate[]): { x: number; label: string }[] {
  const shown = new Set([0, Math.floor((days.length - 1) / 2), days.length - 1])
  return days.flatMap((day, index) => (shown.has(index) ? [{ x: xAt(index, days.length), label: dayLabel(day) }] : []))
}

/** « DAU sur 30 jours, de 1 210 à 1 480 ; WAU de … ; MAU de … » : la courbe dite en clair. */
export function activityCurveLabel(series: readonly DayActives[], count: number): string {
  const ends = (measure: ActivityMeasure) => ({
    first: cockpitNumber(series[0]?.[measure] ?? null),
    last: cockpitNumber(series.at(-1)?.[measure] ?? null),
  })
  return [t(".curve_label.dau", { count, ...ends("dau") }), t(".curve_label.wau", ends("wau")), t(".curve_label.mau", ends("mau"))].join(
    " ; ",
  )
}

/** « 42 % » ; « — » pour un jour que toute la cohorte n'a pas atteint, jamais 0 %. */
export const activityRetentionRate = (rate: number | null): string => (rate === null ? DASH : `${roundHalfUp(rate)}${NBSP}%`)

/** De J0 (100 %) aux jours atteints, à l'échelle de l'onglet Rétention. */
export const activityRetentionPoints = (rates: ActivityRetentionModel["rates"]): string =>
  [100, ...rates].flatMap((rate, step) => (rate === null ? [] : [`${curveX(step, rates.length + 1)},${curveY(rate)}`])).join(" ")

/** « Rétention des élèves inscrits du 3 nov. au 9 nov. : J1 42 %, J7 18 % » : les jours clés atteints. */
export function activityRetentionLabel({ population, rates }: ActivityRetentionModel, { from, to }: DayRange): string {
  const reached = ActivityRules.RETENTION_STEPS.flatMap((step) => {
    const rate = rates[step - 1] ?? null
    return rate === null ? [] : [`J${step} ${activityRetentionRate(rate)}`]
  })
  return t(`.retention_label.${reached.length > 0 ? "reached" : "none"}`, {
    population: t(`.retention_populations.${population}`),
    from: dayLabel(from),
    to: dayLabel(to),
    values: reached.join(", "),
  })
}
