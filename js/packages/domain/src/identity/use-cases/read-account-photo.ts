import type { MembershipRepositoryPort } from "../../classroom/ports/membership-repository-port.ts"
import type { TeachingRepositoryPort } from "../../classroom/ports/teaching-repository-port.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import type { ReadUserPolicy } from "../policies/read-user-policy.ts"
import type { ProfilePhotoStorePort, StoredPhoto } from "../ports/profile-photo-store-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { teachesStudent } from "./taught-student.ts"

type Dependencies = {
  users: UserRepositoryPort
  memberships: MembershipRepositoryPort
  teachings: TeachingRepositoryPort
  photos: ProfilePhotoStorePort
  policy: ReadUserPolicy
}

/** La photo de profil d'un compte, pour qui peut lire ce compte (ADR-0060). */
export class ReadAccountPhoto {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden | not_found (compte inconnu ou sans photo) */
  async call({ actor, targetPublicId }: { actor: Actor | null; targetPublicId: string }): Promise<Result<StoredPhoto>> {
    const target = await this.#deps.users.findByPublicId({ publicId: targetPublicId })
    if (!target) return failure("not_found")

    // Classe active ou archivée, comme la liste nominative.
    const teachesTarget = await teachesStudent(this.#deps, { actor, target, activeOnly: false })
    const allowed = this.#deps.policy.call({ actor, target, teachesTarget })
    if (!allowed.ok) return allowed

    const photo = await this.#deps.photos.read({ userId: target.id })
    return photo ? success(photo) : failure("not_found")
  }
}
