import schoolHealth from "#i18n/generated/teams/cockpit/school_health.ts"
import { roundHalfUp, scope } from "#i18n/index.ts"
import { DASH, NBSP, signOf } from "./cockpit-helper.ts"

const t = scope(schoolHealth, "teams.cockpit.school_healths.show")

export const SPARK_WIDTH = 80
export const SPARK_HEIGHT = 22
const SPARK_PAD = 3

/** Le signe et le mot disent la tendance, jamais la couleur seule. */
export const PILL = { at_risk: "bg-warning-soft text-warning", growing: "bg-success-soft text-success", stable: "bg-mist text-ink" }
export const STROKE = { at_risk: "stroke-warning", growing: "stroke-success", stable: "stroke-mute" }

/** « +18 % », « −31 % » ; « — » sans point de départ. */
export const schoolHealthChange = (change: number | null): string =>
  change === null ? DASH : `${signOf(roundHalfUp(change))}${roundHalfUp(Math.abs(change))}${NBSP}%`

/** « x,y x,y … » : la série mise à l'échelle de sa propre amplitude ; plate au milieu si toutes les valeurs sont égales. */
export function schoolHealthPoints(series: readonly number[]): string {
  const [low, high] = [Math.min(...series), Math.max(...series)]
  const span = SPARK_HEIGHT - 2 * SPARK_PAD
  return series
    .map((value, index) => {
      const x = (index * SPARK_WIDTH) / (series.length - 1)
      const y = high === low ? SPARK_HEIGHT / 2 : SPARK_PAD + (span * (high - value)) / (high - low)
      return `${roundHalfUp(x, 1).toFixed(1)},${roundHalfUp(y, 1).toFixed(1)}`
    })
    .join(" ")
}

/** La série dite en clair pour l'aria-label. */
export const schoolHealthSeriesLabel = (series: readonly number[]): string =>
  t(".series_label", { from: series[0] ?? null, to: series.at(-1) ?? null })
