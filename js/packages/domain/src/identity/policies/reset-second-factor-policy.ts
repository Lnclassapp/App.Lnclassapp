import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import type { User } from "../entities/user.ts"

/** Un compte seulement décrit (l'affichage du geste) n'a pas d'id. */
type Target = Pick<User, "isTeam"> & { readonly id: number | null }

export class ResetSecondFactorPolicy {
  /**
   * La cible est toujours exigée. content et field n'ont jamais le geste : réinitialiser le TOTP d'un admin, avec un code de
   * récupération du PIN, donne son compte (B-001).
   */
  call({ actor, target }: { actor: Actor | null; target: Target | null }): Result {
    if (!actor?.isTeam || actor.teamRole !== "admin" || target === null) return failure("forbidden")
    return target.isTeam && target.id !== actor.userId ? success() : failure("forbidden")
  }
}
