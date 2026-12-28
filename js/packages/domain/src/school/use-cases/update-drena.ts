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

/** Renomme une DRENA ; son slug ne bouge pas. */
export class UpdateDrena {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden, not_found, invalid, conflict (nom pris). */
  async call({ actor, publicId, dto }: { actor: Actor | null; publicId: string; dto: DrenaInput }): Promise<Result<Drena>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed

    const current = await this.#deps.drenas.findByPublicId({ publicId })
    if (current === null) return failure("not_found")
    if (!dto.errors.empty) return failure("invalid", dto.errors.toRecord())

    const drena = new Drena({ id: current.id, publicId: current.publicId, slug: current.slug, name: dto.name })
    return this.#deps.transaction.call(async () => {
      const updated = await this.#deps.drenas.update({ drena })
      if (!updated.ok) return updated

      await this.#deps.auditLog.record({
        action: "school.changed",
        actorId: author(actor).userId,
        at: this.#deps.clock.now(),
        subjectType: "Drena",
        subjectId: drena.id,
        metadata: { change: "drena.updated", name: drena.name, previous_name: current.name },
      })
      return updated
    })
  }
}
