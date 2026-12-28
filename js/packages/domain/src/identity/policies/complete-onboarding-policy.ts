import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"

/** Le use case n'agit que sur le profil de l'acteur (actor.userId) : il n'y a pas de cible à comparer. */
export class CompleteOnboardingPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeacher ? success() : failure("forbidden")
  }
}
