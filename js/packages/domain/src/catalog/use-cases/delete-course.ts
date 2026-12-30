import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Course } from "../entities/course.ts"
import type { CourseRepositoryPort } from "../ports/course-repository-port.ts"
import { authorize, type JournaledAction } from "./team-action.ts"

/** L'équipe supprime une leçon sans activité d'élève ; geste au journal (ADR-0136). */
export class DeleteCourse {
  readonly #deps: JournaledAction & { courses: CourseRepositoryPort }

  constructor(deps: JournaledAction & { courses: CourseRepositoryPort }) {
    this.#deps = deps
  }

  /** → la leçon supprimée, telle que lue avant | forbidden | not_found | conflict { base: ["student_activity"] } */
  async call({ actor, slug }: { actor: Actor | null; slug: string }): Promise<Result<Course>> {
    const { courses, auditLog, transaction, policy, clock } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const course = await courses.findBySlug({ slug })
    if (course === null) return failure("not_found")

    // La vérification suit le verrou de la leçon et de son contenu : une séance, une lecture ou un devoir écrit en même temps attend
    // la fin de la transaction, ou il est déjà là et la vérification le voit.
    return transaction.call(async () => {
      const activity = await courses.lockForDeletion({ id: course.id })
      if (activity === null) return failure("not_found")
      if (activity.isAny) return failure("conflict", { base: ["student_activity"] })

      const deleted = await courses.delete({ id: course.id })
      await auditLog.record({
        action: "content.deleted",
        actorId: allowed.value.userId,
        subjectType: "Course",
        subjectId: course.id,
        metadata: { slug, name: course.name, status: course.status, deleted },
        at: clock.now(),
      })
      return success(course)
    })
  }
}
