import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { ExerciseSession } from "../entities/exercise-session.ts"

export class SubmitAttemptPolicy {
  call({ actor, session }: { actor: Actor | null; session: Pick<ExerciseSession, "studentId" | "isStarted"> }): Result {
    if (!actor?.isStudent || session.studentId !== actor.userId) return failure("forbidden")

    return session.isStarted ? success() : failure("forbidden", { base: ["session_closed"] })
  }
}
