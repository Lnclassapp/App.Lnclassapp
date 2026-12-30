import { databaseTransaction } from "@lnclass/db"
import type { ImportSchemaPort } from "@lnclass/domain/catalog/ports/import-schema-port"
import type { Importer } from "@lnclass/domain/catalog/use-cases/importer"
import { RunImport } from "@lnclass/domain/catalog/use-cases/run-import"
import { StartImport } from "@lnclass/domain/catalog/use-cases/start-import"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Result } from "@lnclass/domain/shared/result"
import { log } from "#server/http/log.ts"
import { ImportFileStore } from "#server/infrastructure/catalog/repositories/import-file-store.ts"
import { ImportReportRepository } from "#server/infrastructure/catalog/repositories/import-report-repository.ts"
import { ImportSchemaValidator } from "#server/infrastructure/catalog/repositories/import-schema-validator.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { defineJob, type Job } from "../runner.ts"

export type ReportPayload = { reportId: number }

type ImportJobOptions<Data extends object, Plan> = {
  name: string
  adapter: () => Importer<Data, Plan>
  /** Les schémas de config/schemas ; un test en fournit d'autres. */
  schema?: () => ImportSchemaPort
}

/**
 * La tâche d'un type d'import : RunImport sur les vrais repositories et l'adaptateur du type.
 * Un seul import d'un même type à la fois : un second rapport attend que le premier soit fini.
 */
export const importJob = <Data extends object, Plan>({
  name,
  adapter,
  schema = () => new ImportSchemaValidator(),
}: ImportJobOptions<Data, Plan>): Job<ReportPayload> =>
  defineJob<ReportPayload>({
    name,
    exclusive: true,
    expireInSeconds: StartImport.STALE_AFTER,
    async perform({ reportId }) {
      const engine = new RunImport({
        adapter: adapter(),
        schema: schema(),
        reports: new ImportReportRepository(),
        files: new ImportFileStore(),
        users: new UserRepository(),
        auditLog: new AuditLogRepository(),
        transaction: databaseTransaction,
        clock: systemClock,
      })
      return logFailure(await engine.call({ reportId }), { job: name, reportId })
    },
  })

/**
 * Un échec rendu par le use case (conflict, forbidden…) laisserait la tâche « réussie » sans trace : l'id du rapport et le code seuls
 * sont journalisés, aucune donnée personnelle (B-043). « reason » et non « code », que le journal masque. → le résultat, inchangé
 */
export function logFailure<T>(result: Result<T>, { job, reportId }: ReportPayload & { job: string }): Result<T> {
  if (!result.ok) log[result.code === "conflict" ? "warn" : "error"]("use_case_failed", { job, reportId, reason: result.code })
  return result
}
