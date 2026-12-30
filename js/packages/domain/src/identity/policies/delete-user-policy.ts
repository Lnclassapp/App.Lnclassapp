import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import type { User } from "../entities/user.ts"

export class DeleteUserPolicy {
  /**
   * target absent : l'acteur peut-il traiter une demande (le geste s'affiche) ? Enseignant, direction et équipe sont refusés :
   * leurs rattachements ne sont pas encore traités par l'anonymisation.
   */
  call({ actor, target = null }: { actor: Actor | null; target?: Pick<User, "isStudent"> | null }): Result {
    if (!actor?.isTeam || actor.teamRole !== "admin") return failure("forbidden")
    return target === null || target.isStudent ? success() : failure("forbidden")
  }
}
