import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TaughtClassroom } from "./classroom-teacher.ts"
import { TeachPolicy } from "./teach-policy.ts"

/** Assigner ou archiver une ressource : comme TeachPolicy, sur une classe active (ADR-0048). */
export class AssignPolicy {
  call({ actor, classroom }: { actor: Actor | null; classroom: TaughtClassroom & { readonly isActive: boolean } }): Result {
    const teach = new TeachPolicy().call({ actor, classroom })
    if (!teach.ok) return teach
    if (!classroom.isActive) return failure("forbidden", { base: ["classroom_archived"] })

    return success()
  }
}
