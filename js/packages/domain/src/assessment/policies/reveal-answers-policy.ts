import { ReadPublishedPolicy } from "../../catalog/policies/read-published-policy.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { Exercise } from "../entities/exercise.ts"

export class RevealAnswersPolicy {
  /**
   * Décision du porteur (2026-09-25) : l'enseignant prépare avec la correction, même pour un exercice pas encore assigné ;
   * l'élève ne la voit jamais ici, pas même après sa tentative.
   */
  call({ actor, exercise }: { actor: Actor | null; exercise: Pick<Exercise, "isReadableChainPublished"> }): Result {
    if (!actor?.isTeam && !actor?.isTeacher) return failure("forbidden")

    return new ReadPublishedPolicy().call({ actor, content: exercise })
  }
}
