import type { FeatureVerdict } from "@lnclass/domain/analytics/entities/feature-verdict"
import { numberWithPrecision } from "#i18n/index.ts"
import type { BadgeTone } from "#web/components/badge.tsx"
import { DASH, NBSP, oneDecimal } from "../cockpit-helper.ts"

/** Le verdict se lit par son mot ; la teinte l'accompagne sans le remplacer. */
export const VERDICT_TONES = {
  core: "success",
  push: "brand",
  improve: "warning",
  too_early: "neutral",
} as const satisfies Record<FeatureVerdict, BadgeTone>

/** « 86 % », « 33,3 % » ; « — » sans mesure. */
export const featurePercent = (value: number | null): string =>
  value === null ? DASH : `${numberWithPrecision(value, { precision: 1, stripInsignificantZeros: true, separator: "," })}${NBSP}%`

/** « 5,1 » ; « — » sans utilisateur. */
export const featureDays = (value: number | null): string => (value === null ? DASH : oneDecimal(value))

/** La largeur de la barre dans un viewBox de 100 : 0 sans mesure. */
export const featureBarWidth = (value: number | null): number => Math.min(Math.max(value ?? 0, 0), 100)
