import { AuditRetention } from "@lnclass/domain/identity/entities/audit-retention"
import { EraseAuditIpsPolicy } from "@lnclass/domain/identity/policies/erase-audit-ips-policy"
import { EraseAuditIps } from "@lnclass/domain/identity/use-cases/erase-audit-ips"
import { systemClock } from "@lnclass/domain/shared/clock"
import { log } from "#server/http/log.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { defineJob } from "#server/jobs/runner.ts"

/** ADR-0080 : chaque nuit, l'adresse IP des événements d'audit de plus de 12 mois s'efface ; l'événement reste. */
export default defineJob({
  name: "identity/erase_audit_ips",
  cron: "30 4 * * *",
  async perform() {
    const at = monthsBefore(systemClock.now(), AuditRetention.IP_MONTHS)
    const result = await new EraseAuditIps({ auditLog: new AuditLogRepository(), policy: new EraseAuditIpsPolicy() }).call({ at })
    if (!result.ok) throw new Error(`EraseAuditIps : ${result.code}`)
    // Le nombre traité est journalisé, zéro compris : une tâche muette ne se distingue pas d'une tâche qui ne tourne pas.
    log.info("audit_ips_erased", { count: result.value })
    return result.value
  },
})

/** « months.ago » : le 29 février retombe sur le 28. */
function monthsBefore(now: Date, months: number): Date {
  const at = new Date(now)
  at.setUTCMonth(at.getUTCMonth() - months)
  if (at.getUTCDate() !== now.getUTCDate()) at.setUTCDate(0)
  return at
}
