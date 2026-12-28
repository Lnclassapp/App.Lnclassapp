import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Quitter un de ses établissements, jamais le dernier (ADR-0094 §4.3). */
export class LeaveSchoolPolicy {
  /** attached : il a une ligne teacher_schools pour cet établissement ; schoolsCount : tous ses rattachements. */
  call({ actor, attached, schoolsCount }: { actor: Actor | null; attached: boolean; schoolsCount: number }): Result {
    if (!actor?.isTeacher) return failure("forbidden")
    if (!attached) return failure("not_found")
    if (schoolsCount < 2) return failure("forbidden", { base: ["last_school"] })
    return success()
  }
}
