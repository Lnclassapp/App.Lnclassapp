import type { Trend } from "@lnclass/domain/assessment/entities/comprehension"
import type { BadgeLevel } from "@lnclass/domain/assessment/entities/grading"
import { createElement as h } from "react"
import messages from "#i18n/generated/assessment/comprehension.ts"
import { scope } from "#i18n/index.ts"
import type { IconName } from "#web/components/icon.tsx"
import { iconHref } from "#web/lib/asset.ts"

const t = scope(messages, "assessment.comprehension.trends")

const TREND_ICONS = {
  progress: "arrow-trending-up",
  decline: "arrow-trending-down",
  stable: "arrow-long-right",
  stagnant: "arrow-long-right",
} as const satisfies Record<Trend, IconName>
/** La teinte du palier va sur l'icône seule. */
export const BADGE_ICON_CLASSES: Readonly<Record<BadgeLevel, string>> = {
  bronze: "text-warning",
  silver: "text-mute",
  gold: "text-gold",
  diamond: "text-info",
}

/** null : un seul essai, sans signe. */
export function trendIcon(trend: Trend): IconName
export function trendIcon(trend: Trend | null): IconName | null
export function trendIcon(trend: Trend | null): IconName | null {
  return trend && TREND_ICONS[trend]
}
export const trendLabel = (trend: Trend | null): string => t(`.${trend ?? "single"}`)

/** Un palier à zéro s'atténue. */
export const comprehensionBadgeClass = (level: BadgeLevel, count: number): string => (count === 0 ? "text-line" : BADGE_ICON_CLASSES[level])

/** Le trophée d'un palier, à la taille donnée. */
export const ComprehensionTrophy = ({ className, size = "size-4" }: { className: string; size?: string }) =>
  h(
    "svg",
    { className: `${size} shrink-0 ${className}`, "aria-hidden": true, focusable: "false" },
    h("use", { href: iconHref("mini", "trophy") }),
  )
