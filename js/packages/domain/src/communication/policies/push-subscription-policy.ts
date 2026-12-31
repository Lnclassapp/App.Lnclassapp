import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Seul un élève ou un enseignant non anonymisé agit sur ses propres notifications (abonnement, interrupteur, report de la carte). */
export class PushSubscriptionPolicy {
  /** user : le compte visé, null s'il n'existe pas. */
  call({ actor, user }: { actor: Actor | null; user: { readonly id: number; readonly isAnonymized: boolean } | null }): Result {
    if (!(actor?.isStudent || actor?.isTeacher) || !user || user.isAnonymized) return failure("forbidden")
    return actor.userId === user.id ? success() : failure("forbidden")
  }
}
