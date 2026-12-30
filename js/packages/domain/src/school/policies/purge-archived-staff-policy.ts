import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Supprimer les directions archivées : le système seul, sans acteur (ADR-0077 §4.3). */
export class PurgeArchivedStaffPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor === null ? success() : failure("forbidden")
  }
}
