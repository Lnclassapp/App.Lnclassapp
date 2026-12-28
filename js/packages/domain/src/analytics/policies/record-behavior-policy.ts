import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Toute personne connectée écrit ses propres faits de comportement ; le rôle précis d'un fait est vérifié par son use case. */
export class RecordBehaviorPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor ? success() : failure("forbidden")
  }
}
