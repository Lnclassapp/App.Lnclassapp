import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { ManageSchoolPolicy } from "../policies/manage-school-policy.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"
import { author } from "./support.ts"

type Dependencies = {
  schools: SchoolRepositoryPort
  auditLog: AuditLogPort
  policy: ManageSchoolPolicy
  transaction: TransactionPort
  clock: Clock
}

/** Supprime un établissement qui n'a jamais servi ; sinon l'équipe le désactive. */
export class DeleteSchool {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden, not_found, conflict { base: ["referenced"] }. */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result> {
    const { schools, auditLog, policy, transaction, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const school = await schools.findByPublicId({ publicId })
    if (school === null) return failure("not_found")

    return transaction.call(async () => {
      const deleted = await schools.deleteIfUnreferenced({ id: school.id })
      if (!deleted.ok) return deleted

      await auditLog.record({
        action: "school.changed",
        actorId: author(actor).userId,
        at: clock.now(),
        subjectType: "School",
        subjectId: school.id,
        metadata: { change: "deleted", public_id: school.publicId, name: school.name },
      })
      return deleted
    })
  }
}
