import { ImportKind } from "../../catalog/entities/import-kind.ts"
import type { ImportReport } from "../../catalog/entities/import-report.ts"
import type { ImportQueuePort } from "../../catalog/ports/import-queue-port.ts"
import type { ImportReportRepositoryPort } from "../../catalog/ports/import-report-repository-port.ts"
import { enqueueReport } from "../../catalog/use-cases/enqueue-report.ts"
import { StartImport } from "../../catalog/use-cases/start-import.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { ManageSchoolPolicy } from "../../school/policies/manage-school-policy.ts"
import type { Clock } from "../../shared/clock.ts"
import type { Result } from "../../shared/result.ts"
import { author } from "./support.ts"

type Dependencies = {
  reports: ImportReportRepositoryPort
  queue: ImportQueuePort
  policy: ManageSchoolPolicy
  clock: Clock
}

/** Lance la génération des classes manquantes : un rapport sans fichier, puis la tâche (ADR-0056). */
export class StartClassroomGeneration {
  static readonly KIND = ImportKind.CLASSROOM_GENERATION

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden, conflict (une génération déjà en cours), unavailable (la file a refusé la tâche : rapport failed). */
  async call({ actor }: { actor: Actor | null }): Promise<Result<ImportReport>> {
    const { reports, queue, policy, clock } = this.#deps
    const kind = StartClassroomGeneration.KIND
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const at = clock.now()
    // Même limite que les imports : un rapport bloqué depuis 10 minutes ne bloque plus le type (ADR-0039).
    await reports.failStale({ kind, before: new Date(at.getTime() - StartImport.STALE_AFTER * 1000), at })
    const created = await reports.create({ kind, checksumSha256: null, importedById: author(actor).userId, at })
    if (!created.ok) return created
    return (await enqueueReport({ reports, queue }, created.value, { at })) ?? created
  }
}
