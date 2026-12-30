import { Grading } from "@lnclass/domain/assessment/entities/grading"
import { NextStep } from "@lnclass/domain/assessment/entities/next-step"
import type { FollowUpBadge, FollowUpComprehension, FollowUpMedal } from "#contracts/classroom/assignment-follow-ups.ts"
import badges from "#i18n/generated/assessment/badges.ts"
import comprehensionTexts from "#i18n/generated/assessment/comprehension.ts"
import { scope } from "#i18n/index.ts"

const t = scope(comprehensionTexts, "assessment.comprehension")
const levels = scope(badges, "assessment.badges.levels")

export const badgeLabel = (badge: FollowUpBadge): string => (badge === "none" ? t(".badge_none") : levels(`.${badge}`))

/** Les médailles présentes dans la classe, la plus haute d'abord. */
export const medalsOf = (counts: FollowUpComprehension["badgeCounts"]): FollowUpMedal[] =>
  [...Grading.BADGE_ORDER].reverse().filter((level) => counts[level] > 0)

/** « 5 en Or, 5 en Bronze » ; vide sans médaille. */
export const medalSummary = (counts: FollowUpComprehension["badgeCounts"]): string =>
  medalsOf(counts)
    .map((level) => t(".medal_part", { count: counts[level], level: badgeLabel(level) }))
    .join(", ")

/** Le prochain geste, en une phrase ; null si personne n'a fait l'exercice, ou si le geste est la relance : la page la dit déjà. */
export function nextStepText(comprehension: FollowUpComprehension): string | null {
  const { done, present, readable, category, badgeCounts, trendCounts } = comprehension
  const decline = trendCounts.decline
  const step = NextStep.for({ done, pending: present - done, readable, dominant: category, decline })
  switch (step) {
    case null:
    case "chase":
    case "remind":
      return null
    case "watch_decline":
      return t(".next_step.watch_decline", { count: decline })
    case "revisit_notion":
      return t(".next_step.revisit_notion", {
        count: badgeCounts.none + badgeCounts.bronze,
        target: revisitTarget(comprehension, "notion"),
      })
    case "revisit_questions":
      return t(".next_step.revisit_questions", { target: revisitTarget(comprehension, "questions") })
    default:
      return t(`.next_step.${step}`)
  }
}

/** « la question 3 », la moins réussie de la classe ; sans tentative, de quoi dire quand même quoi reprendre. */
const revisitTarget = ({ weakestQuestion }: FollowUpComprehension, fallback: "notion" | "questions"): string =>
  weakestQuestion === null ? t(`.next_step.target.${fallback}`) : t(".next_step.target.question", { number: weakestQuestion })
