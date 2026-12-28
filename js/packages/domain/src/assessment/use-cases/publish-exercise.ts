import type { Actor } from "../../identity/entities/actor.ts"
import { transitionContentStatus } from "../../shared/content-status.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { Exercise } from "../entities/exercise.ts"
import { changeStatus, type ExerciseWriteDependencies } from "./exercise-status-change.ts"

export class PublishExercise {
  readonly #deps: ExerciseWriteDependencies

  constructor(deps: ExerciseWriteDependencies) {
    this.#deps = deps
  }

  /**
   * → l'exercice relu | forbidden | not_found
   *   | conflict { base: ["transition_not_allowed" | "parent_not_published" | "not_publishable"] }
   *   | conflict { base: ["image_missing" | "image_alt_blank"], number: ["N"] } (la première question en cause, ADR-0105 §4.4)
   */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<Exercise | null>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!actor) return failure("forbidden")

    const exercise = await this.#deps.exercises.findByPublicId({ publicId })
    if (!exercise) return failure("not_found")

    // parentsPublished : la fiche essentielle et son cours, toute la chaîne que l'élève doit pouvoir lire.
    const parentPublished = exercise.parentsPublished === true
    const transition = transitionContentStatus({ from: exercise.status, to: "published", parentPublished })
    if (!transition.ok) return transition
    if (!exercise.isPublishable) return failure("conflict", { base: ["not_publishable"] })

    const [refused] = Object.entries(exercise.imageErrors)
    if (refused) return failure("conflict", { base: refused[1].slice(0, 1), number: [refused[0]] })

    return changeStatus(this.#deps, { actor, exercise, to: "published" })
  }
}
