import type { ReadPublishedPolicy } from "../../catalog/policies/read-published-policy.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Exercise } from "../entities/exercise.ts"
import type { ExerciseRepositoryPort } from "../ports/exercise-repository-port.ts"
import type { ImageState, QuestionImageStorePort } from "../ports/question-image-store-port.ts"

/**
 * public : exercice lisible de tous (chaîne publiée), le navigateur la garde, en cache privé (ADR-0105 §4.5).
 * exercisePublicId : pour la règle du niveau de l'élève, tenue par la route ; null si non rattachée.
 */
export type ReadableQuestionImage = ImageState & {
  readonly public: boolean
  readonly data: () => Promise<Uint8Array | null>
}

export class ReadQuestionImage {
  readonly #images: Pick<QuestionImageStorePort, "find" | "download">
  readonly #exercises: Pick<ExerciseRepositoryPort, "findByPublicId">
  readonly #policy: Pick<ReadPublishedPolicy, "call">

  constructor(deps: {
    images: Pick<QuestionImageStorePort, "find" | "download">
    exercises: Pick<ExerciseRepositoryPort, "findByPublicId">
    policy: Pick<ReadPublishedPolicy, "call">
  }) {
    this.#images = deps.images
    this.#exercises = deps.exercises
    this.#policy = deps.policy
  }

  /** Le fichier n'est jamais lu avant la règle de lecture : `data` le lit à la demande. */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<ReadableQuestionImage>> {
    const image = await this.#images.find({ publicId })
    if (!image) return failure("not_found")

    const { contentType, exercisePublicId } = image
    const exercise = exercisePublicId === null ? null : await this.#exercises.findByPublicId({ publicId: exercisePublicId })
    if (!this.#isReadable(actor, image, exercise)) return failure("not_found")

    return success({
      contentType,
      exercisePublicId,
      public: exercise?.isReadableChainPublished === true,
      data: () => this.#images.download({ publicId }),
    })
  }

  /** Une image non rattachée se lit comme un brouillon : par l'équipe seule. */
  #isReadable(actor: Actor | null, image: ImageState, exercise: Exercise | null): boolean {
    if (image.exercisePublicId === null) return actor?.isTeam === true
    return exercise !== null && this.#policy.call({ actor, content: exercise }).ok
  }
}
