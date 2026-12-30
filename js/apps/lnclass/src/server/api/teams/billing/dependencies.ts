import { databaseTransaction } from "@lnclass/db"
import { ManageBillingPolicy } from "@lnclass/domain/billing/policies/manage-billing-policy"
import { systemClock } from "@lnclass/domain/shared/clock"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"

/** Ce que reçoit chaque geste de l'équipe sur les cartes et l'argent, en plus de ses dépôts. */
export const billingDependencies = () => ({
  auditLog: new AuditLogRepository(),
  eventLog: new EventLogRepository(),
  transaction: databaseTransaction,
  policy: new ManageBillingPolicy(),
  clock: systemClock,
})
