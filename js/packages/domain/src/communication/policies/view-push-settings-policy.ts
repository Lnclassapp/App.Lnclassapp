import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Voir la page « Notifications » (réglages, historique) : toute l'équipe, quel que soit son rôle d'équipe. */
export class ViewPushSettingsPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam ? success() : failure("forbidden")
  }
}
