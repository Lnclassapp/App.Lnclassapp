import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Activer une carte et lire Mon abonnement : l'élève seul. */
export class ActivateCardPolicy {
  call({ actor }: { actor: Actor | null }): Result<Actor> {
    return actor?.isStudent ? success(actor) : failure("forbidden")
  }
}
