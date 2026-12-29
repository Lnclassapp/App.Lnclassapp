import type { ProgressModel } from "#contracts/assessment/session-results.ts"
import messages from "#i18n/generated/assessment/session_results.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { badgeLabel } from "../badges-helper.ts"

const t = scope(messages, "assessment.session_results.progress")
const ICONS = {
  progress: { name: "arrow-trending-up", tone: "text-success" },
  first_medal: { name: "arrow-trending-up", tone: "text-success" },
  stable: { name: "check-circle", tone: "text-success" },
  decline: { name: "book-open", tone: "text-mute" },
} as const

/** Une copie sans médaille n'a pas de palier à nommer : la phrase rappelle la meilleure médaille, ou fête la première. */
function keyOf({ trend, firstMedal, currentMedal, medalDebut }: ProgressModel): keyof typeof ICONS | null {
  if (currentMedal === null) return "decline"
  if (medalDebut) return "first_medal"
  if (trend === "progress" && firstMedal === currentMedal) return "stable"
  return trend === "stagnant" ? null : trend
}

/** UDR-0073 : le progrès, à l'élève seul, dès qu'il a une médaille à nommer ; « Tu restes autour de… » n'est plus dit. */
export function SessionProgress({ progress }: { progress: ProgressModel }) {
  const key = progress.trend === "stagnant" || progress.bestMedal === null ? null : keyOf(progress)
  if (!key) return null
  const { name, tone } = ICONS[key]
  return (
    <p id="session_progress" className="flex items-start gap-3 rounded-card bg-info-soft px-4 py-4 text-sm text-ink">
      <Icon name={name} variant="mini" size="sm" className={`mt-0.5 ${tone}`} />
      <span>
        {t(`.${key}`, {
          first: badgeLabel(progress.firstMedal),
          best: badgeLabel(progress.bestMedal),
          current: badgeLabel(progress.currentMedal),
        })}
      </span>
    </p>
  )
}
