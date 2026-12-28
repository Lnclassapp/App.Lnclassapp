import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

const TEAM_ROLES: readonly string[] = ["admin", "field"]

/** Changer la fonction d'une direction : l'équipe admin ou field, jamais une direction (ADR-0092 §4.3). */
export class SetStaffPositionPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam && TEAM_ROLES.includes(actor.teamRole ?? "") ? success() : failure("forbidden")
  }
}
