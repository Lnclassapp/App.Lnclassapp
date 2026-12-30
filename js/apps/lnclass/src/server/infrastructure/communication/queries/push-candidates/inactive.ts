import { PushCandidate } from "@lnclass/domain/communication/entities/push-candidate"
import type { PushCandidatesPort } from "@lnclass/domain/communication/ports/push-candidates-port"
import { addDays, daysBetween, startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { LastActivity } from "./last-activity.ts"
import { Subscribers } from "./subscribers.ts"

const STEPS: readonly number[] = [3, 7, 14]

/**
 * Motif inactive : élève abonné sans activité depuis 3, 7 ou 14 jours (dates d'Abidjan, à UTC+0), une relance par palier. Le palier
 * est atteint le jour même ; passé le dernier, plus rien sans nouvelle activité.
 */
export class Inactive implements PushCandidatesPort {
  static readonly STEPS = STEPS
  readonly #lastActivity: LastActivity

  constructor({ lastActivity = new LastActivity() }: { lastActivity?: LastActivity } = {}) {
    this.#lastActivity = lastActivity
  }

  async for({ now, userIds = null }: { now: Date; userIds?: readonly number[] | null }): Promise<PushCandidate[]> {
    const today = toCalendarDate(now)
    const endOfDay = new Date(startOfDay(addDays(today, 1)).getTime() - 1)
    const lastActive = await this.#lastActivity.at({ userIds: await Subscribers.userIds(userIds) })
    return [...lastActive].flatMap(([userId, last]) => {
      const day = toCalendarDate(last)
      const step = daysBetween(day, today)
      if (!STEPS.includes(step)) return []
      return [new PushCandidate({ userId, motive: "inactive", objectKey: `inactive:${day}:${step}`, url: "/", validUntil: endOfDay })]
    })
  }
}
