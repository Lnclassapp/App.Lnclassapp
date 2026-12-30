import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { School } from "../entities/school.ts"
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

/** Passe un établissement inactif, sans rien effacer. */
export class DeactivateSchool {
  static readonly INACTIVE = "inactive"
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Une école déjà inactive est rendue telle quelle, sans écriture. Refus : forbidden, not_found. */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<School>> {
    const { schools, auditLog, policy, transaction, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const school = await schools.findByPublicId({ publicId })
    if (school === null) return failure("not_found")
    if (school.status === DeactivateSchool.INACTIVE) return success(school)

    school.status = DeactivateSchool.INACTIVE
    return transaction.call(async () => {
      const updated = await schools.update({ school })
      if (!updated.ok) return updated

      await auditLog.record({
        action: "school.changed",
        actorId: author(actor).userId,
        at: clock.now(),
        subjectType: "School",
        subjectId: updated.value.id,
        metadata: { change: "deactivated", public_id: updated.value.publicId },
      })
      return updated
    })
  }
}
