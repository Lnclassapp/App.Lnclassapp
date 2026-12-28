import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Toute personne connectée lit la bibliothèque (le choix des auteurs) ; seule l'équipe l'écrit. */
export class ManageIllustrationsPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam ? success() : failure("forbidden")
  }
}
