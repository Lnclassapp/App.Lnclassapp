import type { ExerciseRepositoryPort } from "../../assessment/ports/exercise-repository-port.ts"
import type { PublishExercise } from "../../assessment/use-cases/publish-exercise.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Course } from "../entities/course.ts"
import type { Essential } from "../entities/essential.ts"
import type { CourseRepositoryPort } from "../ports/course-repository-port.ts"
import type { EssentialRepositoryPort } from "../ports/essential-repository-port.ts"
import type { PublishCourse } from "./publish-course.ts"
import type { PublishEssential } from "./publish-essential.ts"
import { authorize, type TeamPolicy } from "./team-action.ts"

const ROOTS = ["course", "essential"] as const
export type CascadeRoot = (typeof ROOTS)[number]

export type CascadeSummary = {
  /** La racine relue. */
  readonly root: Course | Essential | null
  /** Nombres publiés. */
  readonly essentials: number
  readonly exercises: number
  /** Exercices restés en brouillon. */
  readonly skipped: number
  /** Ceux, parmi eux, refusés pour une image (ADR-0105 §4.4) ; les autres n'ont pas de question bien construite. */
  readonly skippedImages: number
}
const IMAGE_REASONS: readonly unknown[] = ["image_missing", "image_alt_blank"]

type Dependencies = {
  courses: CourseRepositoryPort
  essentials: EssentialRepositoryPort
  exercises: ExerciseRepositoryPort
  publishCourse: Pick<PublishCourse, "call">
  publishEssential: Pick<PublishEssential, "call">
  publishExercise: Pick<PublishExercise, "call">
  transaction: TransactionPort
  policy: TeamPolicy
}

/** « Tout publier » : un cours (ou une fiche), puis ses fiches et ses exercices brouillons, en une transaction. */
export class PublishCascade {
  static readonly ROOTS = ROOTS
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * Seuls les brouillons descendent : une fiche ou un exercice archivé le reste. La racine est publiée si elle ne l'est pas, avec les règles
   * de son use case ; chaque publication est inscrite au journal par son use case.
   * → le bilan | forbidden | not_found | conflict (la racine ou son cours n'est pas publiable) : alors rien n'est écrit
   */
  async call({ actor, root, slug }: { actor: Actor | null; root: CascadeRoot; slug: string }): Promise<Result<CascadeSummary>> {
    if (!ROOTS.includes(root)) throw new RangeError(`racine inconnue : ${root}`)

    const allowed = authorize(this.#deps.policy, actor)
    if (!allowed.ok) return allowed

    const record = await this.#find(root, slug)
    if (record === null) return failure("not_found")
    return this.#deps.transaction.call(() => this.#cascade(allowed.value, root, record))
  }

  async #cascade(actor: Actor, root: CascadeRoot, record: Course | Essential): Promise<Result<CascadeSummary>> {
    const { essentials, exercises, publishCourse, publishEssential, publishExercise } = this.#deps
    const { id, slug } = record
    if (record.status !== "published") {
      const published = await (root === "course" ? publishCourse : publishEssential).call({ actor, slug })
      if (!published.ok) return published
    }

    let publishedEssentials = 0
    for (const draft of root === "course" ? await essentials.draftSlugs({ courseId: id }) : []) {
      if ((await publishEssential.call({ actor, slug: draft })).ok) publishedEssentials += 1
    }

    const summary = { exercises: 0, skipped: 0, skippedImages: 0 }
    for (const publicId of await exercises.draftPublicIds(root === "course" ? { courseId: id } : { essentialId: id })) {
      const result = await publishExercise.call({ actor, publicId })
      if (result.ok) summary.exercises += 1
      else {
        summary.skipped += 1
        if (result.errors.base?.some((reason) => IMAGE_REASONS.includes(reason))) summary.skippedImages += 1
      }
    }
    return success({ root: await this.#find(root, slug), essentials: publishedEssentials, ...summary })
  }

  #find(root: CascadeRoot, slug: string): Promise<Course | Essential | null> {
    return root === "course" ? this.#deps.courses.findBySlug({ slug }) : this.#deps.essentials.findBySlug({ slug })
  }
}
