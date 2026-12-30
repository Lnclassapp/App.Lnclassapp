import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Le pilotage : tout membre de l'équipe, quel que soit son sous-rôle (ADR-0062). */
export class ReadIndicatorsPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam ? success() : failure("forbidden")
  }
}
