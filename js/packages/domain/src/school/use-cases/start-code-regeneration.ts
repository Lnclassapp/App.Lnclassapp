import { ImportError } from "../../catalog/entities/import-error.ts"
import { ImportKind } from "../../catalog/entities/import-kind.ts"
import type { ImportReport } from "../../catalog/entities/import-report.ts"
import type { ImportQueuePort } from "../../catalog/ports/import-queue-port.ts"
import type { ImportDetails, ImportReportRepositoryPort } from "../../catalog/ports/import-report-repository-port.ts"
import { StartImport } from "../../catalog/use-cases/start-import.ts"
import { SchoolYear } from "../../classroom/entities/school-year.ts"
import type { ClassroomRepositoryPort } from "../../classroom/ports/classroom-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import type { ErrorRecord } from "../../shared/errors.ts"
import { type Failure, failure, type Result } from "../../shared/result.ts"
import type { CodeRegenerationInput } from "../dtos/code-regeneration-input.ts"
import type { SchoolSelection } from "../dtos/school-selection.ts"
import type { RegenerateCodesInBulkPolicy } from "../policies/regenerate-codes-in-bulk-policy.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"
import { author } from "./support.ts"

type Dependencies = {
  reports: ImportReportRepositoryPort
  queue: ImportQueuePort
  schools: SchoolRepositoryPort
  classrooms: ClassroomRepositoryPort
  policy: RegenerateCodesInBulkPolicy
  clock: Clock
}

/** L'équipe admin lance une régénération de masse : sélection comptée, nombre confirmé, rapport créé, tâche en file (ADR-0096). */
export class StartCodeRegeneration {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * Refus : forbidden ; invalid (target inclusion ; base empty ; typed_count mismatch) ; conflict (une régénération du même genre
   * déjà en cours) ; unavailable (la file a refusé la tâche : le rapport est passé failed, rien n'a été changé).
   */
  async call({ actor, dto }: { actor: Actor | null; dto: CodeRegenerationInput }): Promise<Result<ImportReport>> {
    const { reports, policy, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed
    if (dto.target === null || !dto.errors.empty) return failure("invalid", dto.errors.toRecord())

    const now = clock.now()
    const kind = dto.target
    const { selection } = dto
    const byYear = kind === ImportKind.CLASSROOM_LINK_REGENERATION && dto.currentYearOnly
    const schoolYear = byYear ? SchoolYear.current(toCalendarDate(now)) : null
    const count = await this.#count(kind, selection, schoolYear, now)
    const refused = confirmationError(count, dto)
    if (refused) return failure("invalid", refused)

    // Après la validation : un nombre refusé ne touche aucun rapport. Un rapport sans signe de vie ne bloque plus le genre (ADR-0039).
    await reports.failStale({ kind, before: new Date(now.getTime() - StartImport.STALE_AFTER * 1000), at: now })
    // Le rapport garde la sélection et le nombre attendu, jamais un code ni un jeton (ADR-0096 §2).
    return this.#launch(author(actor), kind, now, { selection: { ...selection.toH(), school_year: schoolYear }, expected_count: count })
  }

  /** La sélection est recomptée au lancement : c'est ce nombre que l'équipe confirme (UDR-0104). */
  #count(kind: string, selection: SchoolSelection, schoolYear: string | null, createdBefore: Date): Promise<number> {
    const { schools, classrooms } = this.#deps
    if (kind === ImportKind.SCHOOL_CODE_REGENERATION) return schools.countForCodeRegeneration({ selection, createdBefore })
    return classrooms.countForLinkRegeneration({ selection, schoolYear, createdBefore })
  }

  async #launch(actor: Actor, kind: string, at: Date, details: ImportDetails): Promise<Result<ImportReport>> {
    const { reports, queue } = this.#deps
    const created = await reports.create({ kind, checksumSha256: null, importedById: actor.userId, at, details })
    if (!created.ok || (await queue.enqueue({ kind, reportId: created.value.id }))) return created

    return this.#unqueued(created.value, details, at)
  }

  /** Sans tâche, le rapport resterait en file, et le genre bloqué, jusqu'à la limite. */
  async #unqueued({ id }: ImportReport, details: ImportDetails, at: Date): Promise<Failure> {
    const counts = { totalCount: 0, importedCount: 0, skippedCount: 0, errorCount: 0 }
    const errors = [new ImportError({ path: "$", code: "not_enqueued" })]
    await this.#deps.reports.finish({ id, status: "failed", counts, details, errors, at })
    return failure("unavailable")
  }
}

/** Une seule DRENA ou un seul établissement : la portée se lit dans la modale. Ailleurs, le nombre tapé doit être le bon. */
function confirmationError(count: number, { selection, typedCount }: CodeRegenerationInput): ErrorRecord | null {
  if (count === 0) return { base: ["empty"] }
  return selection.isScoped || typedCount === count ? null : { typed_count: ["mismatch"] }
}
