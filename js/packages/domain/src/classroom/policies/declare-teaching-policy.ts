import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Un enseignant se déclare dans une classe active de son école principale (ADR-0030). */
export class DeclareTeachingPolicy {
  call({ actor, classroom }: { actor: Actor | null; classroom: { readonly schoolId: number | null; readonly isActive: boolean } }): Result {
    if (!actor?.isTeacher) return failure("forbidden")
    if (actor.schoolId === null || actor.schoolId !== classroom.schoolId) return failure("forbidden", { base: ["other_school"] })
    if (!classroom.isActive) return failure("forbidden", { base: ["classroom_archived"] })

    return success()
  }
}
