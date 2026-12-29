import type { ProgressModel } from "#contracts/assessment/session-results.ts"
import messages from "#i18n/generated/assessment/session_results.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { badgeLabel, gradeText } from "../badges-helper.ts"

const t = scope(messages, "assessment.session_results.progress")
const ICONS = {
  progress: { name: "arrow-trending-up", tone: "text-success" },
  first_medal: { name: "arrow-trending-up", tone: "text-success" },
  stable: { name: "check-circle", tone: "text-success" },
  decline: { name: "book-open", tone: "text-mute" },
} as const

/** Le progrès compare des notes que l'élève a lues ; sa première médaille est fêtée comme une récompense (UDR-0207). */
function sentenceOf({ trend, firstGrade, bestGrade, currentGrade, currentMedal, medalDebut }: ProgressModel) {
  if (trend === null || trend === "stagnant" || firstGrade === null || bestGrade === null) return null
  const best = gradeText(bestGrade)
  if (currentGrade === null) return { key: "decline", text: t(".decline", { best }) } as const
  if (medalDebut) return { key: "first_medal", text: t(".first_medal", { current: badgeLabel(currentMedal) }) } as const

  const current = gradeText(currentGrade)
  // La tendance compte aussi les copies « À refaire », sans note : la phrase ne se dit que si les notes lues la confirment.
  if (trend === "decline") return bestGrade > currentGrade ? ({ key: "decline", text: t(".decline", { best }) } as const) : null
  if (trend === "stable" || firstGrade >= currentGrade) return { key: "stable", text: t(".stable", { current }) } as const
  return { key: "progress", text: t(".progress", { first: gradeText(firstGrade), current }) } as const
}

/** UDR-0073 : le progrès, à l'élève seul, dès qu'il a une note à nommer ; « Tu restes autour de… » n'est plus dit. */
export function SessionProgress({ progress }: { progress: ProgressModel }) {
  const sentence = sentenceOf(progress)
  if (!sentence) return null
  const { name, tone } = ICONS[sentence.key]
  return (
    <p id="session_progress" className="flex items-start gap-3 rounded-card bg-info-soft px-4 py-4 text-sm text-ink">
      <Icon name={name} variant="mini" size="sm" className={`mt-0.5 ${tone}`} />
      <span>{sentence.text}</span>
    </p>
  )
}
