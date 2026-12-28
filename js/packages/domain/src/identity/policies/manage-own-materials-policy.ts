import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"

/**
 * Le compte et l'établissement viennent de l'acteur (route sans identifiant) : rien d'autre à comparer.
 * Sans établissement courant (écran d'attente), il n'a aucune liste à modifier.
 */
export class ManageOwnMaterialsPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeacher && actor.schoolId !== null ? success() : failure("forbidden")
  }
}
