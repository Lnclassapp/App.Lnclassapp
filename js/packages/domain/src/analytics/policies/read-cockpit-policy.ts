import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Seule l'équipe, quel que soit son rôle d'équipe, lit le Cockpit ; la route rend 404 à tout autre compte, jamais 403. */
export class ReadCockpitPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam ? success() : failure("forbidden")
  }
}
