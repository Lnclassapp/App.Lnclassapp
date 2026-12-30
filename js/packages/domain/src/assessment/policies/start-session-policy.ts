import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Exercise } from "../entities/exercise.ts"

export class StartSessionPolicy {
  call({ actor, exercise }: { actor: Actor | null; exercise: Pick<Exercise, "isReadableChainPublished"> }): Result {
    if (!actor?.isStudent) return failure("forbidden")

    return exercise.isReadableChainPublished ? success() : failure("forbidden", { base: ["not_published"] })
  }
}
