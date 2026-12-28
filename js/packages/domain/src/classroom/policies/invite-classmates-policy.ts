import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Seul un élève invite ses camarades dans sa classe. */
export class InviteClassmatesPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isStudent ? success() : failure("forbidden")
  }
}
