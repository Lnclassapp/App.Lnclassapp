import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Points relais, lots, annulations, versements et caisse : l'équipe, quel que soit son sous-rôle. */
export class ManageBillingPolicy {
  call({ actor }: { actor: Actor | null }): Result<Actor> {
    return actor?.isTeam ? success(actor) : failure("forbidden")
  }
}
