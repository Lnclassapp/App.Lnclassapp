import { databaseTransaction } from "@lnclass/db"
import { ManageSchoolStructurePolicy } from "@lnclass/domain/school/policies/manage-school-structure-policy"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Failure } from "@lnclass/domain/shared/result"
import { t } from "#i18n/server.ts"
import type { AppContext } from "#server/http/env.ts"
import type { FlashKind } from "#server/http/responses.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"

/** Ce que demandent tous les gestes sur les classes d'un établissement. */
export const structureDependencies = () => ({
  classrooms: new ClassroomRepository(),
  schools: new SchoolRepository(),
  auditLog: new AuditLogRepository(),
  policy: new ManageSchoolStructurePolicy(),
  transaction: databaseTransaction,
  clock: systemClock,
})

const STATUSES: Partial<Record<Failure["code"], 403 | 404>> = { forbidden: 403, not_found: 404 }

/**
 * Un refus garde son statut HTTP ; tout autre motif (conflit, saisie) est un 422. Le motif se dit dans une notification et le
 * bloc se relit : la confirmation se referme, « déjà archivée » rafraîchit la carte.
 */
export function refuseInPlace(c: AppContext, { code, errors }: Failure, scope: string, kind: FlashKind): Response {
  const entry = errors["base"]?.[0] ?? code
  const reason = typeof entry === "string" ? entry : entry.code
  return c.json({ flash: { kind, message: t(`${scope}.${reason}`) }, refresh: true }, STATUSES[code] ?? 422)
}
