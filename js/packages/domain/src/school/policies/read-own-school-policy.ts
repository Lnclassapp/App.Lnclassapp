import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** La direction lit son seul établissement ; aucun autre rôle ne lit ses pages (ADR-0065). */
export class ReadOwnSchoolPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isSchoolAdmin && actor.schoolId !== null ? success() : failure("forbidden")
  }
}
