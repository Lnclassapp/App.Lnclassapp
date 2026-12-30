import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { HealthModel } from "#contracts/teams/health/overviews.ts"
import health from "#i18n/generated/teams/health.ts"
import { numberWithPrecision, roundHalfUp, scope } from "#i18n/index.ts"
import { DASH, dayLabel, NBSP, oneDecimal } from "../cockpit-helper.ts"

const t = scope(health, "teams.health")
/** « contrôleur#action » ; tout autre texte venu de la base est montré tel quel, jamais lu comme une clé. */
const ROUTE_KEY = /^([a-z0-9_]+(?:\/[a-z0-9_]+)*)#([a-z0-9_]+)$/

/** « 92 % » ; « — » sans mesure. */
export const healthPercent = (value: number | null): string => (value === null ? DASH : `${roundHalfUp(value)}${NBSP}%`)

/** « 0,3 % » ; « < 0,1 % » plutôt que « 0 % » quand il y a des erreurs ; « — » sans requête. */
export function healthErrorPercent(value: number | null, errors: number): string {
  if (value === null) return DASH
  if (errors > 0 && roundHalfUp(value, 1) === 0) return `< 0,1${NBSP}%`
  return `${numberWithPrecision(value, { precision: 1, separator: ",", stripInsignificantZeros: true })}${NBSP}%`
}

/** « 850 ms » sous la seconde, « 1,9 s » au-delà. */
export const healthDuration = (ms: number): string => (ms < 1000 ? `${roundHalfUp(ms)}${NBSP}ms` : `${oneDecimal(ms / 1000)}${NBSP}s`)

/** « 4 déc. » : le jour où la mesure a commencé. */
export const healthDay = (time: string): string => dayLabel(toCalendarDate(new Date(time)))

/** Le nom de l'écran ; à défaut sa route. */
export function healthScreenLabel(key: string): string {
  const [, controller, action] = ROUTE_KEY.exec(key) ?? []
  return (controller && action && t.maybe(`.routes.${controller}.${action}`)) || key
}

/** « OK », le retard en jours, la dernière exécution en échec, ou « — ». */
export function healthNightlyValue({ nightlyStatus, nightlyLateDays }: Pick<HealthModel, "nightlyStatus" | "nightlyLateDays">): string {
  if (nightlyStatus === "unknown") return DASH
  return nightlyStatus === "late" ? t(".nightly.late", { count: nightlyLateDays ?? 0 }) : t(`.nightly.${nightlyStatus}`)
}
