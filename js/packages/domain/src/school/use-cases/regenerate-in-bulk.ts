import { ImportError } from "../../catalog/entities/import-error.ts"
import { ImportKind } from "../../catalog/entities/import-kind.ts"
import type { ImportReport } from "../../catalog/entities/import-report.ts"
import type { ImportReportRepositoryPort } from "../../catalog/ports/import-report-repository-port.ts"
import { Tally } from "../../catalog/use-cases/run-import.ts"
import type { LoggerPort } from "../../communication/ports/logger-port.ts"
import type { AuditLogPort, AuditMetadata } from "../../identity/ports/audit-log-port.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Failure, failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import { SchoolSelection } from "../dtos/school-selection.ts"
import type { RegenerationCandidate } from "../entities/regeneration-candidate.ts"
import type { RegenerateCodesInBulkPolicy } from "../policies/regenerate-codes-in-bulk-policy.ts"

export type RegenerateInBulkDependencies = {
  reports: ImportReportRepositoryPort
  users: UserRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  /** Revérifiée pour l'auteur du lancement. */
  policy: RegenerateCodesInBulkPolicy
  clock: Clock
  logger: LoggerPort
  /** Objets par transaction ; les tests la réduisent. */
  batchSize?: number
}

export type RegenerationBatchInput = {
  readonly selection: SchoolSelection
  readonly schoolYear: string | null
  readonly createdBefore: Date
  readonly afterId: number
  readonly limit: number
}

type Run = { readonly report: ImportReport; readonly launchedAt: Date; readonly tally: Tally }
type FinalStatus = "completed" | "failed"

const BATCH_SIZE = 200
/**
 * Un code tiré déjà pris est refusé par l'index unique : un objet est rejoué cinq fois au plus, sur collision seulement ; tout
 * autre refus de la base n'est tenté qu'une fois (ADR-0057, ADR-0096 §4.3).
 */
const ATTEMPTS = 5
/** Un nouveau lancement a passé ce rapport failed (failStale) pendant que la tâche tournait : elle s'arrête sans rien dire de plus. */
const STOPPED = failure("conflict", { base: ["no_longer_running"] })

/** Moteur des régénérations de masse : rapport pris ou repris, droit revérifié, lots de 200, « déjà changé », rejeu (ADR-0096). */
export abstract class RegenerateInBulk {
  static readonly BATCH_SIZE = BATCH_SIZE
  static readonly ATTEMPTS = ATTEMPTS

  readonly #deps: RegenerateInBulkDependencies
  readonly #batchSize: number

  constructor(deps: RegenerateInBulkDependencies) {
    this.#deps = deps
    this.#batchSize = deps.batchSize ?? BATCH_SIZE
  }

  protected abstract fetch(input: RegenerationBatchInput): Promise<readonly RegenerationCandidate[]>
  /** → les ids écrits */
  protected abstract replace(input: {
    candidates: readonly RegenerationCandidate[]
    at: Date
    unchangedSince: Date
  }): Promise<readonly number[]>
  protected abstract auditEntry(candidate: RegenerationCandidate): { readonly subjectId: number; readonly metadata: AuditMetadata }
  protected async prepare(): Promise<void> {}

  /**
   * → le rapport completed. Refus : conflict (ni à prendre ni à reprendre : déjà fini, ou inconnu ; ou plus en cours en chemin),
   * forbidden (droit retiré ou compte anonymisé : rapport failed, avec son motif). Une exception imprévue passe le rapport
   * failed, puis remonte à la tâche.
   */
  async call({ reportId: id }: { reportId: number }): Promise<Result<ImportReport>> {
    const { reports, clock } = this.#deps
    const at = clock.now()
    // Repris : la file ne relance une tâche qu'après un arrêt propre du processus ; un processus tué net laisse le rapport importing
    // jusqu'au prochain lancement. La garde « inchangé depuis le lancement » évite le double.
    if (!((await reports.claim({ id, at })) || (await reports.resume({ id, at })))) {
      return failure("conflict", { base: ["already_claimed"] })
    }

    const report = await this.#find(id)
    const tally = new Tally()
    try {
      if (report.createdAt === null) throw new Error("rapport sans date de lancement")
      return await this.#run({ report, launchedAt: report.createdAt, tally })
    } catch (error) {
      await this.#finish(report, tally, "failed")
      throw error
    }
  }

  async #run(run: Run): Promise<Result<ImportReport>> {
    const { reports, users, policy } = this.#deps
    const { report, tally } = run
    const actor = report.importedById === null ? null : await users.actorFor({ userId: report.importedById })
    if (!policy.call({ actor }).ok) return this.#forbid(run)
    if (!(await reports.advance({ id: report.id, status: "importing", processedCount: 0 }))) return STOPPED

    await this.prepare()
    if (!((await this.#regenerate(run)) && (await this.#finish(report, tally, "completed")))) return STOPPED

    await this.#audit(run)
    return success(await this.#find(report.id))
  }

  /** Le motif est au rapport (UDR-0105) : le droit de l'auteur a été retiré, ou son compte anonymisé, depuis le lancement. */
  async #forbid({ report, tally }: Run): Promise<Failure> {
    tally.note([new ImportError({ path: "$", code: "forbidden" })])
    await this.#finish(report, tally, "failed")
    return failure("forbidden")
  }

  /**
   * La sélection est rejouée lot après lot, bornée au lancement : un objet créé ensuite n'en est pas (RM-14).
   * → false si le rapport n'est plus en cours (advance refusé) : le moteur s'arrête.
   */
  async #regenerate(run: Run): Promise<boolean> {
    const { report, launchedAt: createdBefore } = run
    const { selection: params, schoolYear } = launched(report.details)
    const selection = SchoolSelection.from(params)
    let afterId = 0
    let processedCount = 0
    while (true) {
      const batch = await this.fetch({ selection, schoolYear, createdBefore, afterId, limit: this.#batchSize })
      const last = batch.at(-1)
      if (last === undefined) return true

      await this.#writeBatch(batch, run)
      afterId = last.id
      processedCount += batch.length
      if (!(await this.#deps.reports.advance({ id: report.id, status: "importing", processedCount }))) return false
    }
  }

  /** Changé depuis le lancement (un par un, ou avant la mort de la tâche) : compté « déjà changé », jamais réécrit. */
  async #writeBatch(batch: readonly RegenerationCandidate[], run: Run): Promise<void> {
    const fresh = batch.filter((candidate) => !candidate.changedSince(run.launchedAt))
    skip(run.tally, batch.length - fresh.length)
    if (fresh.length === 0) return

    const written = await this.#deps.transaction.attempt(() => this.#write(fresh, run))
    if (written.ok) return count(run.tally, fresh, written.value)

    // Lot refusé : rejoué objet par objet.
    for (const candidate of fresh) await this.#writeOne(candidate, run)
  }

  /** Rejoué seulement sur collision (code ou jeton déjà pris, un autre sera tiré) ; toute autre cause : une seule tentative. */
  async #writeOne(candidate: RegenerationCandidate, run: Run): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      const written = await this.#deps.transaction.attemptWithCause(() => this.#write([candidate], run))
      if (written.ok) return count(run.tally, [candidate], written.value)
      if (attempt === ATTEMPTS || written.errors.cause?.[0] !== "collision") return this.#refuse(candidate, run, written)
    }
  }

  /** L'objet est en erreur avec la classe de l'exception ; le journal nomme le rapport et l'objet, jamais un code ni un jeton. */
  #refuse({ label }: RegenerationCandidate, { report, tally }: Run, refusal: Failure): void {
    const exception = refusal.errors.exception?.[0] ?? null
    this.#deps.logger.warn(`[regeneration] écriture refusée : rapport ${report.publicId}, ${label}, ${exception}`)
    tally.invalid([new ImportError({ path: label, code: "write_failed", params: { exception } })])
  }

  /** Un seul UPDATE gardé, puis une ligne d'audit par objet écrit, dans la même transaction. → ids écrits */
  async #write(candidates: readonly RegenerationCandidate[], { report, launchedAt }: Run): Promise<readonly number[]> {
    const at = this.#deps.clock.now()
    const ids = await this.replace({ candidates, at, unchangedSince: launchedAt })
    const entries = candidates
      .filter(({ id }) => ids.includes(id))
      .map((candidate) => {
        const { subjectId, metadata } = this.auditEntry(candidate)
        return {
          action: "school.changed",
          actorId: report.importedById,
          at,
          subjectType: "School",
          subjectId,
          metadata: { ...metadata, report_public_id: report.publicId },
        }
      })
    await this.#deps.auditLog.recordMany({ entries })
    return ids
  }

  /** Les détails restent ceux du lancement (sélection, nombre attendu) : jamais un code ni un jeton. */
  #finish({ id, details }: ImportReport, tally: Tally, status: FinalStatus): Promise<boolean> {
    const errors = tally.errors.slice(0, ImportKind.MAX_ERRORS)
    return this.#deps.reports.finish({ id, status, counts: tally.counts, details, errors, at: this.#deps.clock.now() })
  }

  async #audit({ report, tally }: Run): Promise<void> {
    const { totalCount, importedCount, skippedCount, errorCount } = tally.counts
    const counts = { total_count: totalCount, imported_count: importedCount, skipped_count: skippedCount, error_count: errorCount }
    await this.#deps.auditLog.record({
      action: "import.run",
      actorId: report.importedById,
      at: this.#deps.clock.now(),
      subjectType: "ImportReport",
      subjectId: report.id,
      metadata: { kind: report.kind, status: "completed", ...counts },
    })
  }

  async #find(id: number): Promise<ImportReport> {
    const report = await this.#deps.reports.find({ id })
    if (report === null) throw new Error(`rapport introuvable : ${id}`)
    return report
  }
}

/** Écarté par la garde de l'UPDATE (changé entre la lecture et l'écriture) : « déjà changé ». */
function count(tally: Tally, candidates: readonly RegenerationCandidate[], ids: readonly number[]): void {
  tally.add({ imported: ids.length, details: {} })
  skip(tally, candidates.length - ids.length)
}

function skip(tally: Tally, times: number): void {
  for (let done = 0; done < times; done++) tally.skip()
}

/** Ce que StartCodeRegeneration a écrit au rapport (jsonb). */
function launched({ selection }: ImportReport["details"]): { selection: Record<string, unknown> | null; schoolYear: string | null } {
  if (typeof selection !== "object" || selection === null) return { selection: null, schoolYear: null }
  const params: Record<string, unknown> = { ...selection }
  return { selection: params, schoolYear: typeof params.school_year === "string" ? params.school_year : null }
}
