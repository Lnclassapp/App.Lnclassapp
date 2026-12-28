import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Drena } from "../entities/drena.ts"
import type { ManageSchoolPolicy } from "../policies/manage-school-policy.ts"
import type { DrenaRepositoryPort } from "../ports/drena-repository-port.ts"
import { author } from "./support.ts"

type Dependencies = {
  drenas: DrenaRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: ManageSchoolPolicy
  clock: Clock
}

export class DeleteDrena {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Rend la DRENA supprimée. Refus : forbidden, not_found, conflict { base: ["has_schools"] }. */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<Drena>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed

    const drena = await this.#deps.drenas.findByPublicId({ publicId })
    if (drena === null) return failure("not_found")

    return this.#deps.transaction.call(async () => {
      const deleted = await this.#deps.drenas.delete({ id: drena.id })
      if (!deleted.ok) return deleted

      await this.#deps.auditLog.record({
        action: "school.changed",
        actorId: author(actor).userId,
        at: this.#deps.clock.now(),
        subjectType: "Drena",
        subjectId: drena.id,
        metadata: { change: "drena.deleted", name: drena.name },
      })
      return success(drena)
    })
  }
}
