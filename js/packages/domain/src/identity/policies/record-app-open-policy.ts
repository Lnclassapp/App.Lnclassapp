import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"

/**
 * Le use case n'agit que sur le compte de l'acteur (actor.userId) : il n'y a pas de cible à comparer. Minimisation :
 * la direction et l'équipe, que le pilotage ne compte pas, ne laissent aucune trace d'usage.
 */
export class RecordAppOpenPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isStudent || actor?.isTeacher ? success() : failure("forbidden")
  }
}
