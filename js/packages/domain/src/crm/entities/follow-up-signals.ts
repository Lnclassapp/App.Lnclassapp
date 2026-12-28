import { type CalendarDate, daysBetween } from "../../shared/calendar-date.ts"
import type { DisplayedStage } from "./stage.ts"

const REASONS = ["overdue", "usage_lost", "demo_stalled", "registered_idle"] as const
export type FollowUpReason = (typeof REASONS)[number]

// En jours : depuis la dernière activité, sans échange, depuis le premier rattachement.
const USAGE_LOST_RANGE = { min: 15, max: 60 } as const
const DEMO_SILENCE = 7
const IDLE_AFTER = 14

export type FollowUpFacts = {
  stage: DisplayedStage
  lastActivityOn: CalendarDate | null
  firstAttachedOn: CalendarDate | null
  lastInteractionOn: CalendarDate | null
  overdue: boolean
  deactivated: boolean
  today: CalendarDate
}

/** Règle « À relancer » : les raisons pour lesquelles une école est à relancer. */
export const FollowUpSignals = {
  REASONS,
  USAGE_LOST_RANGE,
  DEMO_SILENCE,
  IDLE_AFTER,

  /** Dans l'ordre de REASONS ; vide pour une école désactivée ou affichée « Perdue ». */
  reasons({ stage, lastActivityOn, firstAttachedOn, lastInteractionOn, overdue, deactivated, today }: FollowUpFacts): FollowUpReason[] {
    if (deactivated || stage === "lost") return []

    const idleDays = lastActivityOn === null ? null : daysBetween(lastActivityOn, today)
    const signals: Record<FollowUpReason, boolean> = {
      overdue,
      usage_lost: idleDays !== null && idleDays >= USAGE_LOST_RANGE.min && idleDays <= USAGE_LOST_RANGE.max,
      demo_stalled: stage === "demo_done" && (lastInteractionOn === null || daysBetween(lastInteractionOn, today) >= DEMO_SILENCE),
      registered_idle: firstAttachedOn !== null && lastActivityOn === null && daysBetween(firstAttachedOn, today) > IDLE_AFTER,
    }
    return REASONS.filter((reason) => signals[reason])
  },
}
