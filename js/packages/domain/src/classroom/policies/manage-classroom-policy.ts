import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Créer et gérer les classes : l'équipe en V1 (ADR-0030). */
export class ManageClassroomPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam ? success() : failure("forbidden")
  }
}
