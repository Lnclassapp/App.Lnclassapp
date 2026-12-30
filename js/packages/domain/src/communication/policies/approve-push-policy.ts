import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Valider l'envoi d'un motif dans le plan du jour : toute l'équipe, quel que soit son rôle d'équipe. */
export class ApprovePushPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam ? success() : failure("forbidden")
  }
}
