import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

const TEAM_ROLES: readonly (string | null)[] = ["admin", "content"]

/** Gérer le blog : l'équipe admin et content seules (ADR-0038). */
export class ManageArticlesPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam && TEAM_ROLES.includes(actor.teamRole) ? success() : failure("forbidden")
  }
}
