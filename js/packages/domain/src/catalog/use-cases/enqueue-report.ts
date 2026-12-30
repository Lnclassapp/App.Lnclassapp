import { type Failure, failure } from "../../shared/result.ts"
import { ImportError } from "../entities/import-error.ts"
import type { ImportReport } from "../entities/import-report.ts"
import type { ImportQueuePort } from "../ports/import-queue-port.ts"
import type { ImportDetails, ImportReportRepositoryPort } from "../ports/import-report-repository-port.ts"

type Dependencies = { reports: ImportReportRepositoryPort; queue: ImportQueuePort }

/**
 * Met en file la tâche d'un rapport qui vient d'être créé. Refusée, le rapport passe failed (not_enqueued) et l'appelant rend
 * unavailable : sans tâche, il resterait en file, et le genre bloqué, jusqu'à la limite.
 */
export async function enqueueReport(
  { reports, queue }: Dependencies,
  { kind, id }: ImportReport,
  { at, details = {} }: { at: Date; details?: ImportDetails },
): Promise<Failure | null> {
  if (await queue.enqueue({ kind, reportId: id })) return null

  const counts = { totalCount: 0, importedCount: 0, skippedCount: 0, errorCount: 0 }
  await reports.finish({ id, status: "failed", counts, details, errors: [new ImportError({ path: "$", code: "not_enqueued" })], at })
  return failure("unavailable")
}
