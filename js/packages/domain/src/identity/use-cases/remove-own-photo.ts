import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Actor } from "../entities/actor.ts"
import type { User } from "../entities/user.ts"
import type { UpdateSelfPolicy } from "../policies/update-self-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { ProfilePhotoStorePort } from "../ports/profile-photo-store-port.ts"

type Dependencies = {
  photos: ProfilePhotoStorePort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: UpdateSelfPolicy
  clock: Clock
}

/** Chacun retire sa photo de profil ; le retrait est tracé (ADR-0060). */
export class RemoveOwnPhoto {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** user : le compte de l'acteur. → true si une photo a été retirée | forbidden */
  async call({ actor, user, ip }: { actor: Actor | null; user: User; ip: string | null }): Promise<Result<boolean>> {
    const { policy, photos, transaction } = this.#deps
    const allowed = policy.call({ actor, target: user })
    if (!allowed.ok) return allowed
    if (!(await photos.isAttached({ userId: user.id }))) return success(false)

    return transaction.call(async () => success(await this.#remove(user.id, ip)))
  }

  /** La trace s'écrit avant l'effacement : si l'effacement échoue, la transaction annule la trace, jamais l'inverse. */
  async #remove(userId: number, ip: string | null): Promise<boolean> {
    const { photos, auditLog, clock } = this.#deps
    await auditLog.record({
      action: "profile.photo_removed",
      actorId: userId,
      at: clock.now(),
      subjectType: "User",
      subjectId: userId,
      ip,
    })
    return photos.remove({ userId })
  }
}
