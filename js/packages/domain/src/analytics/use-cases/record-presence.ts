import type { Actor } from "../../identity/entities/actor.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { RecordPresencePolicy } from "../policies/record-presence-policy.ts"
import type { PresencePort } from "../ports/presence-port.ts"

/** Un battement du navigateur ajoute 60 s au temps passé du jour (heure d'Abidjan = UTC). */
export class RecordPresence {
  readonly #presences: PresencePort
  readonly #policy: RecordPresencePolicy
  readonly #clock: Clock

  constructor({ presences, policy, clock }: { presences: PresencePort; policy: RecordPresencePolicy; clock: Clock }) {
    this.#presences = presences
    this.#policy = policy
    this.#clock = clock
  }

  /** true : 60 s ajoutées ; false : écart ou plafond, rien d'ajouté. */
  async call({ actor }: { actor: Actor | null }): Promise<Result<boolean>> {
    const allowed = this.#policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!actor) return failure("forbidden")

    const at = this.#clock.now()
    return success(await this.#presences.addBeat({ userId: actor.userId, day: toCalendarDate(at), at }))
  }
}
