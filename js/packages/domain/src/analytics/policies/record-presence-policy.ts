import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

const ROLES: readonly string[] = ["student", "teacher", "school_admin"]

/** L'élève, l'enseignant et la direction écrivent leur propre temps passé ; l'équipe n'est pas mesurée. */
export class RecordPresencePolicy {
  static readonly ROLES = ROLES

  call({ actor }: { actor: Actor | null }): Result {
    return actor && ROLES.includes(actor.role) ? success() : failure("forbidden")
  }
}
