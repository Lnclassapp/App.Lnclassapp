import type { Actor } from "../../identity/entities/actor.ts"
import type { User } from "../../identity/entities/user.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { StaffPositionInput } from "../dtos/staff-position-input.ts"
import type { Staff } from "../entities/staff.ts"
import type { SetStaffPositionPolicy } from "../policies/set-staff-position-policy.ts"
import type { StaffRepositoryPort } from "../ports/staff-repository-port.ts"
import { author } from "./support.ts"

/** staff : le rattachement avant le changement ; user : le compte, pour le nom du toast. */
export type Changed = { readonly staff: Staff; readonly user: User | null; readonly position: string }

type Dependencies = {
  staff: StaffRepositoryPort
  users: UserRepositoryPort
  auditLog: AuditLogPort
  policy: SetStaffPositionPolicy
  transaction: TransactionPort
  clock: Clock
}

/** L'équipe change la fonction d'une direction active (ADR-0092 §4.3). */
export class SetStaffPosition {
  static readonly ACTION = "school_staff.position_set"
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * targetPublicId : public_id du compte. Refus : forbidden, invalid (fonction absente ou inconnue), not_found (absent ou
   * archivé), conflict { position: ["head_taken"] } (un autre chef d'établissement est actif).
   */
  async call(input: { actor: Actor | null; targetPublicId: string; dto: StaffPositionInput }): Promise<Result<Changed>> {
    const { staff, policy, transaction } = this.#deps
    const { actor, targetPublicId, dto } = input
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed
    const { position } = dto
    if (!dto.errors.empty || position === null) return failure("invalid", dto.errors.toRecord())

    const target = await staff.findByPublicId({ publicId: targetPublicId })
    if (target === null || target.isArchived) return failure("not_found")

    return transaction.call(() => this.#change(author(actor), target, position))
  }

  /** « Même fonction » n'écrit rien et ne journalise rien : la modale se ferme comme après un changement. */
  async #change(actor: Actor, target: Staff, position: string): Promise<Result<Changed>> {
    const { staff, users, auditLog, clock } = this.#deps
    const outcome = await staff.setPosition({ userId: target.userId, position })
    if (outcome === "head_taken") return failure("conflict", { position: ["head_taken"] })
    if (outcome === "not_found") return failure("not_found")
    if (outcome !== "unchanged") {
      // « from » : la fonction lue sous le verrou par le repository, pas celle de la cible lue avant.
      await auditLog.record({
        action: SetStaffPosition.ACTION,
        actorId: actor.userId,
        at: clock.now(),
        subjectType: "User",
        subjectId: target.userId,
        metadata: { school_id: target.schoolId, from: outcome[1], to: position },
      })
    }
    return success({ staff: target, user: await users.find({ id: target.userId }), position })
  }
}
