import { type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import { AuditRetention } from "../entities/audit-retention.ts"
import type { EraseAuditIpsPolicy } from "../policies/erase-audit-ips-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"

/** Tâche planifiée : efface l'adresse IP des événements d'audit anciens ; l'événement reste (ADR-0080). */
export class EraseAuditIps {
  readonly #deps: { auditLog: AuditLogPort; policy: EraseAuditIpsPolicy }

  constructor(deps: { auditLog: AuditLogPort; policy: EraseAuditIpsPolicy }) {
    this.#deps = deps
  }

  /** at : l'échéance (maintenant - AuditRetention.IP_MONTHS). → événements traités | forbidden */
  async call({ at, actor = null }: { at: Date; actor?: Actor | null }): Promise<Result<number>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed

    return success(await this.#deps.auditLog.eraseIpsBefore({ at, batchSize: AuditRetention.BATCH_SIZE }))
  }
}
