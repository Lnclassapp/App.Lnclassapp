import { CockpitRules } from "@lnclass/domain/analytics/entities/cockpit-rules"
import type { RetentionCell } from "#contracts/teams/cockpit/retentions.ts"
import cockpit from "#i18n/generated/teams/cockpit/shared.ts"
import { roundHalfUp, scope } from "#i18n/index.ts"
import { dayLabel, NBSP } from "../cockpit-helper.ts"

const t = scope(cockpit, "teams.cockpit.bars")

/** Cinq paliers fixes (borne haute du taux, teinte) : texte sombre sur les teintes claires, blanc à partir de 40 %. */
const TONES = [
  [20, "bg-brand/10 text-ink"],
  [40, "bg-brand/30 text-ink"],
  [60, "bg-brand/50 text-on-brand"],
  [80, "bg-brand/70 text-on-brand"],
] as const
const TOP_TONE = "bg-brand/90 text-on-brand"

/** Géométrie de la courbe : viewBox 640 × 220, axes de 0 à 100 %. */
const CURVE = { left: 40, right: 630, top: 20, bottom: 200 } as const

/** « 9 déc. 2026 » */
export const retentionSinceLabel = (): string =>
  `${dayLabel(CockpitRules.TEACHER_ACTIVITY_SINCE)} ${CockpitRules.TEACHER_ACTIVITY_SINCE.slice(0, 4)}`

/** Une cellule : vide hors d'atteinte, « vac. » une semaine de vacances, sinon « 62 % » teinté. */
export function retentionCell(cell: RetentionCell): { text: string; className: string } {
  if (cell === null) return { text: "", className: "bg-mist" }
  if (cell === "holiday") return { text: t(".holiday_short"), className: "bg-line text-mute" }
  const tone = TONES.find(([limit]) => cell < limit)?.[1] ?? TOP_TONE
  return { text: `${roundHalfUp(cell)}${NBSP}%`, className: tone }
}

/** L'abscisse d'un pas parmi `count` points. */
export const curveX = (step: number, count: number): number => roundHalfUp(CURVE.left + (step * (CURVE.right - CURVE.left)) / (count - 1))
/** L'ordonnée d'un taux de 0 à 100. */
export const curveY = (rate: number): number => roundHalfUp(CURVE.bottom - (rate * (CURVE.bottom - CURVE.top)) / 100)

/** Les points de S0 (100 %) au dernier pas. */
export const retentionCurvePoints = (rates: readonly number[]): string =>
  [100, ...rates].map((rate, step) => `${curveX(step, rates.length + 1)},${curveY(rate)}`).join(" ")

export const RETENTION_GRIDLINES = [100, 66, 33, 0].map((value) => ({ value, y: curveY(value) }))
