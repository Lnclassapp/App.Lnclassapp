import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"

/** Le système seul (aucun acteur) efface les adresses IP. */
export class EraseAuditIpsPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor === null ? success() : failure("forbidden")
  }
}
