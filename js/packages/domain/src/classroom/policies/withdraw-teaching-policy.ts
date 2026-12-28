import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Un enseignant se retire d'une classe de son école principale, archivée ou non (audit B-013). */
export class WithdrawTeachingPolicy {
  call({ actor, classroom }: { actor: Actor | null; classroom: { readonly schoolId: number | null } }): Result {
    if (!actor?.isTeacher) return failure("forbidden")
    if (actor.schoolId === null || actor.schoolId !== classroom.schoolId) return failure("forbidden", { base: ["other_school"] })

    return success()
  }
}
