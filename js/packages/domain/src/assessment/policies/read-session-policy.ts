import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { ExerciseSession } from "../entities/exercise-session.ts"

export class ReadSessionPolicy {
  /** teachesStudent : l'élève est dans une classe active que l'enseignant enseigne. */
  call(input: { actor: Actor | null; session: Pick<ExerciseSession, "studentId">; teachesStudent?: boolean }): Result {
    const { actor, session, teachesStudent = false } = input
    if (actor === null) return failure("forbidden")
    if (actor.isTeam) return success()
    if (actor.isStudent && session.studentId === actor.userId) return success()
    if (actor.isTeacher && teachesStudent) return success()

    return failure("forbidden")
  }
}
