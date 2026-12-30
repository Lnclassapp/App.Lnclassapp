import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

const TEAM_ROLES: readonly string[] = ["admin", "field"]

/** Restaurer une direction retirée : l'équipe admin ou field seulement (ADR-0077 §4.3). */
export class RestoreSchoolStaffPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam && TEAM_ROLES.includes(actor.teamRole ?? "") ? success() : failure("forbidden")
  }
}
