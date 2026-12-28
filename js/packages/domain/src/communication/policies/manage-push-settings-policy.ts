import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Changer la case « Automatique » d'un motif de notification : l'équipe, rôle admin seul. */
export class ManagePushSettingsPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam && actor.teamRole === "admin" ? success() : failure("forbidden")
  }
}
