import type { Actor } from "../../identity/entities/actor.ts"
import type { User } from "../../identity/entities/user.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import { type Result, success } from "../../shared/result.ts"
import type { PushSubscriptionPolicy } from "../policies/push-subscription-policy.ts"
import type { PushPreferenceRepositoryPort } from "../ports/push-preference-repository-port.ts"
import { present } from "./present.ts"

/** Le compte de l'acteur ; un visiteur n'en a pas. */
export const accountOf = async (users: Pick<UserRepositoryPort, "find">, actor: Actor | null): Promise<User | null> =>
  actor === null ? null : users.find({ id: actor.userId })

type Dependencies = {
  users: Pick<UserRepositoryPort, "find">
  preferences: PushPreferenceRepositoryPort
  policy: PushSubscriptionPolicy
}

/** L'élève réactive les notifications : l'interrupteur « coupé » est effacé (le navigateur se réabonne ensuite). */
export class TurnOnPush {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden. */
  async call({ actor }: { actor: Actor | null }): Promise<Result> {
    const { users, preferences, policy } = this.#deps
    const allowed = policy.call({ actor, user: await accountOf(users, actor) })
    if (!allowed.ok) return allowed

    await preferences.turnOn({ userId: present(actor).userId })
    return success()
  }
}
