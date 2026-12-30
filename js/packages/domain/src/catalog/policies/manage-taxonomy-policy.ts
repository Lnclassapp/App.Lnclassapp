import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** L'équipe gère niveaux, séries, liaisons niveau-série et matières. */
export class ManageTaxonomyPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam ? success() : failure("forbidden")
  }
}
