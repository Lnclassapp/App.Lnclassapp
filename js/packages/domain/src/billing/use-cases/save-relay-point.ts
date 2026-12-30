import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { RelayPointInput } from "../dtos/relay-point-input.ts"
import { RelayPoint } from "../entities/relay-point.ts"
import type { ManageBillingPolicy } from "../policies/manage-billing-policy.ts"
import type { RelayPointRepositoryPort } from "../ports/relay-point-repository-port.ts"

type Dependencies = {
  relayPoints: RelayPointRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: ManageBillingPolicy
  clock: Clock
}

/** L'équipe crée ou modifie un point relais et remplace les écoles qu'il dessert (ADR-0126 §4.1, §4.10). */
export class SaveRelayPoint {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** publicId : null à la création. → forbidden, invalid, not_found (point relais inconnu) */
  async call(input: { actor: Actor | null; dto: RelayPointInput; publicId?: string | null }): Promise<Result<RelayPoint>> {
    const { actor, dto, publicId = null } = input
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    const existing = publicId === null ? null : await this.#deps.relayPoints.find({ publicId })
    if (publicId !== null && existing === null) return failure("not_found")

    return this.#deps.transaction.call(() => this.#store(allowed.value, dto, existing))
  }

  async #store(actor: Actor, dto: RelayPointInput, existing: RelayPoint | null): Promise<Result<RelayPoint>> {
    const { name, location, phone, active, schoolIds } = dto
    const relayPoint = new RelayPoint({
      id: existing?.id ?? null,
      publicId: existing?.publicId ?? null,
      name,
      location,
      phone,
      active,
      schoolIds,
    })
    const saved = await this.#deps.relayPoints.save({ relayPoint, schoolIds })
    if (!saved.ok) return saved

    await this.#deps.auditLog.record({
      action: "billing.relay_point_saved",
      actorId: actor.userId,
      at: this.#deps.clock.now(),
      subjectType: "RelayPoint",
      subjectId: saved.value.id,
      metadata: { change: existing ? "updated" : "created", name: saved.value.name, school_ids: saved.value.schoolIds },
    })
    return saved
  }
}
