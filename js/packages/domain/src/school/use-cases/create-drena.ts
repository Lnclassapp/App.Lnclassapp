import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { DrenaInput } from "../dtos/drena-input.ts"
import { Drena } from "../entities/drena.ts"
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

export class CreateDrena {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden, invalid, conflict (nom pris). */
  async call({ actor, dto }: { actor: Actor | null; dto: DrenaInput }): Promise<Result<Drena>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!dto.errors.empty) return failure("invalid", dto.errors.toRecord())

    return this.#deps.transaction.call(async () => {
      const created = await this.#deps.drenas.create({ drena: new Drena({ name: dto.name }) })
      if (!created.ok) return created

      await this.#deps.auditLog.record({
        action: "school.changed",
        actorId: author(actor).userId,
        at: this.#deps.clock.now(),
        subjectType: "Drena",
        subjectId: created.value.id,
        metadata: { change: "drena.created", name: created.value.name },
      })
      return created
    })
  }
}
