import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Régénération de masse : seul un admin de l'équipe la lance (ADR-0096 §4.1). */
export class RegenerateCodesInBulkPolicy {
  /** actor null : visiteur, ou auteur anonymisé depuis le lancement (UserRepositoryPort.actorFor) : refusé. */
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam && actor.teamRole === "admin" ? success() : failure("forbidden")
  }
}
