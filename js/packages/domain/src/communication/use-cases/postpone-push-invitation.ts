import type { Actor } from "../../identity/entities/actor.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import type { PushSubscriptionPolicy } from "../policies/push-subscription-policy.ts"
import type { PushPreferenceRepositoryPort } from "../ports/push-preference-repository-port.ts"
import { present } from "./present.ts"
import { accountOf } from "./turn-on-push.ts"

const DELAY_MS = 7 * 86_400_000

type Dependencies = {
  users: Pick<UserRepositoryPort, "find">
  preferences: PushPreferenceRepositoryPort
  policy: PushSubscriptionPolicy
  clock: Clock
}

/** « Plus tard » sur la carte d'invitation : elle ne revient pas avant 7 jours (date gardée côté serveur). */
export class PostponePushInvitation {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden. */
  async call({ actor }: { actor: Actor | null }): Promise<Result> {
    const { users, preferences, policy, clock } = this.#deps
    const allowed = policy.call({ actor, user: await accountOf(users, actor) })
    if (!allowed.ok) return allowed

    const untilTime = new Date(clock.now().getTime() + DELAY_MS)
    await preferences.postponeInvitation({ userId: present(actor).userId, untilTime })
    return success()
  }
}
