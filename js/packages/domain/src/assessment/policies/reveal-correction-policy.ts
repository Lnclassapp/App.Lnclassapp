import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Exercise } from "../entities/exercise.ts"
import type { ExerciseSession } from "../entities/exercise-session.ts"
import { RevealAnswersPolicy } from "./reveal-answers-policy.ts"

type Copy = Pick<ExerciseSession, "exerciseId" | "studentId" | "isCompleted">

export class RevealCorrectionPolicy {
  /**
   * S'applique après ReadSessionPolicy (qui vérifie que l'enseignant enseigne à l'auteur) ; refuse la copie d'un autre exercice.
   * Une copie en cours ou abandonnée n'a pas de correction, et un élève ne lit jamais celle d'autrui.
   */
  call(input: { actor: Actor | null; exercise: Pick<Exercise, "id" | "isReadableChainPublished">; session: Copy }): Result {
    const { actor, exercise, session } = input
    if (session.exerciseId !== exercise.id) return failure("forbidden")
    if (!actor?.isStudent) return new RevealAnswersPolicy().call({ actor, exercise })

    return session.studentId === actor.userId && session.isCompleted ? success() : failure("forbidden")
  }
}
