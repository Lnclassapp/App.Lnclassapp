import type { Actor } from "../../identity/entities/actor.ts"
import { transitionContentStatus } from "../../shared/content-status.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { Exercise } from "../entities/exercise.ts"
import { changeStatus, type ExerciseWriteDependencies } from "./exercise-status-change.ts"

export class ArchiveExercise {
  readonly #deps: ExerciseWriteDependencies

  constructor(deps: ExerciseWriteDependencies) {
    this.#deps = deps
  }

  /** → l'exercice relu | forbidden | not_found | conflict { base: ["transition_not_allowed"] } */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<Exercise | null>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!actor) return failure("forbidden")

    const exercise = await this.#deps.exercises.findByPublicId({ publicId })
    if (!exercise) return failure("not_found")

    const parentPublished = exercise.parentsPublished === true
    const transition = transitionContentStatus({ from: exercise.status, to: "archived", parentPublished })
    if (!transition.ok) return transition

    return changeStatus(this.#deps, { actor, exercise, to: "archived" })
  }
}
