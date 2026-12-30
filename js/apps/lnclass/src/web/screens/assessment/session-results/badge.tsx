import type { BadgeLevel } from "@lnclass/domain/assessment/entities/grading"
import messages from "#i18n/generated/assessment/session_results.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { Icon } from "#web/components/icon.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { badgeLabel, badgesTip } from "../badges-helper.ts"

const t = scope(messages, "assessment.session_results.badge")
const CHIPS = {
  none: "bg-mist text-mute",
  bronze: "bg-warning-soft text-warning",
  silver: "bg-mist text-mute",
  gold: "bg-gold/20 text-ink",
  diamond: "bg-info-soft text-info",
} as const satisfies Record<BadgeLevel | "none", string>

/** La médaille de la copie, en récompense sous la note (UDR-0207) ; sans palier, un but à atteindre, un drapeau. */
export function SessionBadge({ level, earnedNow }: { level: BadgeLevel | null; earnedNow: boolean }) {
  const name = level ? badgeLabel(level) : t(".none")
  return (
    // biome-ignore lint/a11y/useSemanticElements: un groupe nommé, pas un groupe de champs
    <div
      id="session_badge"
      role="group"
      aria-label={level ? t(".label", { level: name }) : name}
      className="flex flex-col items-center gap-2 animate-slide-up"
    >
      <span
        className={`grid size-16 place-items-center rounded-full border-4 border-white shadow-lift ${CHIPS[level ?? "none"]}`}
        aria-hidden="true"
      >
        <Icon name={level ? "trophy" : "flag"} variant="solid" size="lg" />
      </span>
      <div>
        <span className="font-display text-sm font-medium tracking-wide uppercase">{name}</span>
        <InfoTip label={t(".help")}>{badgesTip()}</InfoTip>
      </div>
      {earnedNow && (
        <Badge tone="brand" icon="sparkles">
          {t(".new")}
        </Badge>
      )}
    </div>
  )
}
