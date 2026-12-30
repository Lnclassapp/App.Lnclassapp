import type { Actor } from "../../identity/entities/actor.ts"
import type { User } from "../../identity/entities/user.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { SessionRepositoryPort } from "../../identity/ports/session-repository-port.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Staff } from "../entities/staff.ts"
import type { RemoveSchoolStaffPolicy } from "../policies/remove-school-staff-policy.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"
import type { StaffRepositoryPort } from "../ports/staff-repository-port.ts"
import { Aborted, author, rescueAborted } from "./support.ts"

/** staff : le rattachement avant archivage ; user : le compte, pour le nom du toast. */
export type Archived = { readonly staff: Staff; readonly user: User | null }

type Dependencies = {
  staff: StaffRepositoryPort
  schools: SchoolRepositoryPort
  users: UserRepositoryPort
  sessions: SessionRepositoryPort
  auditLog: AuditLogPort
  policy: RemoveSchoolStaffPolicy
  transaction: TransactionPort
  clock: Clock
}

/** Retire un compte de direction : rattachement archivé, sessions fermées (ADR-0077 §4.3). */
export class ArchiveSchoolStaff {
  static readonly ACTION = "school_staff.archived"
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * targetPublicId : public_id du compte retiré. Refus : not_found (cible absente, déjà archivée, ou d'un autre
   * établissement pour une direction), forbidden (policy).
   */
  call({ actor, targetPublicId }: { actor: Actor | null; targetPublicId: string }): Promise<Result<Archived>> {
    const { staff, schools, policy, transaction, clock } = this.#deps
    // Une archive perdue dans la course (deux onglets) annule la transaction.
    return rescueAborted(async () => {
      const target = await staff.findByPublicId({ publicId: targetPublicId })
      if (target === null || target.isArchived) return failure("not_found")

      const now = clock.now()
      const school = await schools.findById({ id: target.schoolId })
      const allowed = policy.call({ actor, school, target, actorStaff: await this.#actorStaff(actor), now })
      if (!allowed.ok) return allowed

      return transaction.call(() => this.#archive(author(actor), target, now))
    })
  }

  async #actorStaff(actor: Actor | null): Promise<Staff | null> {
    return actor?.isSchoolAdmin ? this.#deps.staff.findByUserId({ userId: actor.userId }) : null
  }

  /**
   * archive verrouille l'établissement : relu après lui, le rattachement de l'auteur voit un retrait concurrent déjà validé.
   * Deux directions qui se retirent l'une l'autre en même temps : la seconde est refusée.
   */
  async #archive(actor: Actor, target: Staff, now: Date): Promise<Result<Archived>> {
    const { staff, users, sessions, auditLog } = this.#deps
    const { userId, schoolId, joinedVia } = target
    if (!(await staff.archive({ userId, byId: actor.userId, at: now }))) throw new Aborted(failure("not_found"))
    if ((await this.#actorStaff(actor))?.isArchived) throw new Aborted(failure("forbidden"))

    await sessions.destroyAllFor({ userId })
    await auditLog.record({
      action: ArchiveSchoolStaff.ACTION,
      actorId: actor.userId,
      at: now,
      subjectType: "User",
      subjectId: userId,
      metadata: { school_id: schoolId, joined_via: joinedVia },
    })
    return success({ staff: target, user: await users.find({ id: userId }) })
  }
}
