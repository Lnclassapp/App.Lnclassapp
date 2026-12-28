import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import type { PushSubscriptionPolicy } from "../policies/push-subscription-policy.ts"
import type { PushPreferenceRepositoryPort } from "../ports/push-preference-repository-port.ts"
import type { PushSubscriptionRepositoryPort } from "../ports/push-subscription-repository-port.ts"
import { present } from "./present.ts"
import { accountOf } from "./turn-on-push.ts"

type Dependencies = {
  users: Pick<UserRepositoryPort, "find">
  preferences: PushPreferenceRepositoryPort
  subscriptions: PushSubscriptionRepositoryPort
  policy: PushSubscriptionPolicy
  clock: Clock
  eventLog: EventLogPort
}

/** L'élève coupe les notifications : pour tous ses navigateurs ; l'abonnement de la session courante est supprimé. */
export class TurnOffPush {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden. */
  async call({ actor, sessionId }: { actor: Actor | null; sessionId: number | null }): Promise<Result> {
    const { users, preferences, subscriptions, policy, clock, eventLog } = this.#deps
    const allowed = policy.call({ actor, user: await accountOf(users, actor) })
    if (!allowed.ok) return allowed

    const now = clock.now()
    const { userId, role, schoolId } = present(actor)
    await preferences.turnOff({ userId, at: now })
    await subscriptions.deleteForSessions({ sessionIds: [sessionId] })
    // Une fois par élève et par jour, sans motif : la coupure vaut pour tous. Un journal en échec n'est pas une erreur, la coupure est faite.
    const dedupKey = `optout:${userId}:${toCalendarDate(now)}`
    await eventLog.record({ event: new Event({ name: "push_opted_out", userId, role, schoolId, occurredAt: now, dedupKey }) })
    return success()
  }
}
