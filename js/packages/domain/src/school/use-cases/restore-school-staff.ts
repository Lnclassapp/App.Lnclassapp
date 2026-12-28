import type { Actor } from "../../identity/entities/actor.ts"
import type { User } from "../../identity/entities/user.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import { Staff } from "../entities/staff.ts"
import type { RestoreSchoolStaffPolicy } from "../policies/restore-school-staff-policy.ts"
import type { StaffRepositoryPort } from "../ports/staff-repository-port.ts"
import { author } from "./support.ts"

/** staff : le rattachement avant restauration ; user : le compte, pour le nom du toast. */
export type Restored = { readonly staff: Staff; readonly user: User | null }

type Dependencies = {
  staff: StaffRepositoryPort
  users: UserRepositoryPort
  auditLog: AuditLogPort
  policy: RestoreSchoolStaffPolicy
  transaction: TransactionPort
  clock: Clock
}

/** L'équipe restaure une direction retirée, avant sa suppression à J+30 (ADR-0077 §4.3). */
export class RestoreSchoolStaff {
  static readonly ACTION = "school_staff.restored"
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * targetPublicId : public_id du compte. Refus : forbidden, not_found (absente ou plus archivée), conflict
   * { base: ["cap_reached"] } (3 directions actives par le code) ou { base: ["head_taken"] } (un autre chef est actif).
   */
  async call({ actor, targetPublicId }: { actor: Actor | null; targetPublicId: string }): Promise<Result<Restored>> {
    const { staff, policy, transaction } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const target = await staff.findByPublicId({ publicId: targetPublicId })
    if (target === null) return failure("not_found")

    return transaction.call(() => this.#restore(author(actor), target))
  }

  async #restore(actor: Actor, target: Staff): Promise<Result<Restored>> {
    const { staff, users, auditLog, clock } = this.#deps
    const outcome = await staff.restore({ userId: target.userId, cap: Staff.CODE_CAP })
    if (outcome === "not_archived") return failure("not_found")
    if (outcome !== "restored") return failure("conflict", { base: [outcome] })

    await auditLog.record({
      action: RestoreSchoolStaff.ACTION,
      actorId: actor.userId,
      at: clock.now(),
      subjectType: "User",
      subjectId: target.userId,
      metadata: { school_id: target.schoolId, joined_via: target.joinedVia },
    })
    return success({ staff: target, user: await users.find({ id: target.userId }) })
  }
}
