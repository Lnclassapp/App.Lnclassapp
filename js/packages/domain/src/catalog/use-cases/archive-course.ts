import type { Actor } from "../../identity/entities/actor.ts"
import { transitionContentStatus } from "../../shared/content-status.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Course } from "../entities/course.ts"
import type { CourseRepositoryPort } from "../ports/course-repository-port.ts"
import { authorize, type JournaledAction } from "./team-action.ts"

/** L'équipe archive un cours publié. Seul son statut change : la visibilité de sa descendance suit la chaîne des parents (ADR-0035). */
export class ArchiveCourse {
  readonly #deps: JournaledAction & { courses: CourseRepositoryPort }

  constructor(deps: JournaledAction & { courses: CourseRepositoryPort }) {
    this.#deps = deps
  }

  /** → la leçon relue | forbidden | not_found | conflict { base: ["transition_not_allowed"] } */
  async call({ actor, slug }: { actor: Actor | null; slug: string }): Promise<Result<Course | null>> {
    const { courses, auditLog, transaction, policy, clock } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const course = await courses.findBySlug({ slug })
    if (course === null) return failure("not_found")

    // Un cours n'a pas de parent : sa chaîne est publiée dès qu'il l'est.
    const transition = transitionContentStatus({ from: course.status, to: "archived", parentPublished: true })
    if (!transition.ok) return transition

    await transaction.call(async () => {
      const at = clock.now()
      await courses.transition({ id: course.id, to: transition.value, at })
      await auditLog.record({
        action: "content.archived",
        actorId: allowed.value.userId,
        subjectType: "Course",
        subjectId: course.id,
        metadata: { slug, from: course.status },
        at,
      })
    })
    return success(await courses.findBySlug({ slug }))
  }
}
