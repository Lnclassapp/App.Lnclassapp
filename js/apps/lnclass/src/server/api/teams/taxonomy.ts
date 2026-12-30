import { databaseTransaction } from "@lnclass/db"
import { ManageTaxonomyPolicy } from "@lnclass/domain/catalog/policies/manage-taxonomy-policy"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { AppContext } from "#server/http/env.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"

/** Ce que reçoit chaque geste de l'équipe sur le référentiel. */
export const taxonomyDependencies = () => ({
  taxonomy: new TaxonomyRepository(),
  auditLog: new AuditLogRepository(),
  transaction: databaseTransaction,
  policy: new ManageTaxonomyPolicy(),
  clock: systemClock,
})

/** Succès d'un geste fait dans la page : le message, sans redirection ; le tableau se relit à sa place (Turbo Stream de Rails). */
export const done = (c: AppContext, message: string): Response => c.json({ flash: { kind: "notice", message } })

/** Refus rendu en place, avec sa raison : la ligne reste. */
export const refused = (c: AppContext, message: string, title?: string): Response =>
  c.json({ flash: { kind: "alert", message, ...(title !== undefined && { title }) } }, 422)
