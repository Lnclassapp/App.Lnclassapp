import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { ProfilePhotoInput } from "../dtos/profile-photo-input.ts"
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

/** Chacun ajoute ou remplace sa photo de profil, petite image vérifiée et sans métadonnées ; chaque changement est tracé (ADR-0060). */
export class ChangeOwnPhoto {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** user : le compte de l'acteur. → forbidden | invalid */
  async call({ actor, user, dto, ip }: { actor: Actor | null; user: User; dto: ProfilePhotoInput; ip: string | null }): Promise<Result> {
    const allowed = this.#deps.policy.call({ actor, target: user })
    if (!allowed.ok) return allowed
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    return this.#deps.transaction.call(() => this.#store(user.id, dto, ip))
  }

  /** L'audit ne garde que la forme de l'image, jamais ses octets. */
  async #store(userId: number, dto: ProfilePhotoInput, ip: string | null): Promise<Result> {
    const { photos, auditLog, clock } = this.#deps
    const { data, contentType, byteSize, width, height } = dto
    const replaced = await photos.isAttached({ userId })
    await photos.attach({ userId, data, contentType })
    await auditLog.record({
      action: "profile.photo_changed",
      actorId: userId,
      at: clock.now(),
      subjectType: "User",
      subjectId: userId,
      metadata: { content_type: contentType, byte_size: byteSize, width, height, replaced },
      ip,
    })
    return success()
  }
}
