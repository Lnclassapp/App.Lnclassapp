import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Seuls un enseignant et une direction écrivent un fait d'usage (consultation, relance, partage) sur leur propre compte. */
export class RecordUsagePolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeacher || actor?.isSchoolAdmin ? success() : failure("forbidden")
  }
}
