import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { ImportUploadInput, Upload } from "../dtos/import-upload-input.ts"
import { ImportFileReport } from "../entities/import-file-report.ts"
import { ImportKind } from "../entities/import-kind.ts"
import type { ImportReport } from "../entities/import-report.ts"
import type { ImportFileStorePort } from "../ports/import-file-store-port.ts"
import type { ImportQueuePort } from "../ports/import-queue-port.ts"
import type { ImportReportRepositoryPort } from "../ports/import-report-repository-port.ts"
import { enqueueReport } from "./enqueue-report.ts"

type Dependencies = {
  reports: ImportReportRepositoryPort
  files: ImportFileStorePort
  queue: ImportQueuePort
  transaction: TransactionPort
  clock: Clock
}

/** Reçoit un envoi d'import (1 à N fichiers) : rapport queued, fichiers stockés, tâche du type mise en file ; rien n'est lu ici. */
export class StartImport {
  /**
   * En secondes. Au-delà, un rapport encore queued, validating ou importing vient d'une tâche tuée ou jamais prise (ADR-0039) : 10 min,
   * quand un import normal dure moins de 2 min.
   */
  static readonly STALE_AFTER = 10 * 60
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → le rapport | invalid | forbidden | conflict { kind: ["already_running"] } | unavailable (la file a refusé : rapport failed) */
  async call({ actor, dto }: { actor: Actor | null; dto: ImportUploadInput }): Promise<Result<ImportReport>> {
    const { reports, files, queue, transaction, clock } = this.#deps
    if (!dto.errors.empty || dto.kind === null) return failure("invalid", dto.errors.toRecord())

    const { kind } = dto
    const allowed = ImportKind.fetch(kind).authorize({ actor })
    if (!allowed.ok) return allowed
    if (actor === null) return failure("forbidden")

    const at = clock.now()
    await reports.failStale({ kind, before: new Date(at.getTime() - StartImport.STALE_AFTER * 1000), at })
    const created = await transaction.call(async () => {
      const report = await reports.create({
        kind,
        checksumSha256: dto.checksumSha256,
        importedById: actor.userId,
        at,
        files: fileReports(dto.files),
      })
      if (report.ok) await files.attach({ reportId: report.value.id, files: dto.files })
      return report
    })
    if (!created.ok) return created
    return (await enqueueReport({ reports, queue }, created.value, { at })) ?? created
  }
}

/** Les noms d'affichage sont fixés ici, une fois : deux fichiers du même nom restent distincts (ADR-0068). */
function fileReports(uploads: readonly Upload[]): ImportFileReport[] {
  const names = ImportFileReport.displayNames(uploads.map((upload) => upload.filename))
  return uploads.map((upload, index) => new ImportFileReport({ name: names[index] ?? upload.filename, byteSize: upload.byteSize }))
}
