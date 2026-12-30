import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Lire et écrire le suivi des écoles : l'équipe `admin` et `field` seuls (ManageSchoolPolicy, elle, admet `content`). */
export class ManageCrmPolicy {
  static readonly TEAM_ROLES = ["admin", "field"] as const

  call({ actor }: { actor: Actor | null }): Result<Actor> {
    const allowed = actor?.isTeam && ManageCrmPolicy.TEAM_ROLES.some((role) => role === actor.teamRole)
    return allowed ? success(actor) : failure("forbidden")
  }
}
