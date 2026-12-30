import { ImportError } from "../../catalog/entities/import-error.ts"
import { ImportKind } from "../../catalog/entities/import-kind.ts"
import type { ImportReport } from "../../catalog/entities/import-report.ts"
import type { ImportReportRepositoryPort } from "../../catalog/ports/import-report-repository-port.ts"
import type { TaxonomyRepositoryPort } from "../../catalog/ports/taxonomy-repository-port.ts"
import { Tally } from "../../catalog/use-cases/run-import.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import type { ManageSchoolPolicy } from "../../school/policies/manage-school-policy.ts"
import type { Inserted, SchoolRepositoryPort } from "../../school/ports/school-repository-port.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { newPublicId } from "../../shared/public-id.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import { type ClassroomGeneration, DefaultClassroomPlan } from "../entities/default-classroom-plan.ts"
import { SchoolYear } from "../entities/school-year.ts"
import type { ClassroomPlanRepositoryPort } from "../ports/classroom-plan-repository-port.ts"
import type { ClassroomRepositoryPort, GeneratedClassroomRow } from "../ports/classroom-repository-port.ts"

type Dependencies = {
  reports: ImportReportRepositoryPort
  schools: SchoolRepositoryPort
  classrooms: ClassroomRepositoryPort
  taxonomy: TaxonomyRepositoryPort
  /** Le barème, lu une fois au démarrage (ADR-0058). */
  classroomPlan: ClassroomPlanRepositoryPort
  users: UserRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  /** Revérifiée pour l'auteur au démarrage (ADR-0028). */
  policy: ManageSchoolPolicy
  clock: Clock
  /** Établissements par transaction ; les tests la réduisent. */
  batchSize?: number
}

type SchoolPlan = {
  readonly school: Inserted
  readonly rows: readonly Omit<GeneratedClassroomRow, "publicId">[]
  readonly skipped: ClassroomGeneration["skipped"]
}
type Outcome = "add" | "skip"

const BATCH_SIZE = 200

/** Génère les classes du barème pour chaque établissement qui n'en a aucune cette année (ADR-0056). */
export class GenerateMissingClassrooms {
  static readonly BATCH_SIZE = BATCH_SIZE

  readonly #deps: Dependencies
  readonly #batchSize: number

  constructor(deps: Dependencies) {
    this.#deps = deps
    this.#batchSize = deps.batchSize ?? BATCH_SIZE
  }

  /**
   * → le rapport completed. Refus : conflict (déjà pris par une autre tâche), forbidden (droit retiré : rapport failed). Une exception
   * imprévue passe le rapport failed, puis remonte à la tâche.
   */
  async call({ reportId }: { reportId: number }): Promise<Result<ImportReport>> {
    const { reports, clock } = this.#deps
    if (!(await reports.claim({ id: reportId, at: clock.now() }))) return failure("conflict", { base: ["already_claimed"] })

    const tally = new Tally()
    try {
      return await this.#run(await this.#find(reportId), tally)
    } catch (error) {
      await this.#finish(reportId, tally, "failed")
      throw error
    }
  }

  async #run(report: ImportReport, tally: Tally): Promise<Result<ImportReport>> {
    const { reports, users, policy } = this.#deps
    const actor = report.importedById === null ? null : await users.actorFor({ userId: report.importedById })
    if (!policy.call({ actor }).ok) {
      await this.#finish(report.id, tally, "failed")
      return failure("forbidden")
    }

    await reports.advance({ id: report.id, status: "importing", processedCount: 0 })
    await this.#generate(report, tally)
    await this.#finish(report.id, tally, "completed")
    await this.#audit(report, tally)
    return success(await this.#find(report.id))
  }

  /** Les candidats sont relus lot après lot : un établissement doté entre-temps n'en est plus un. */
  async #generate(report: ImportReport, tally: Tally): Promise<void> {
    const { reports, schools, taxonomy, classroomPlan, clock } = this.#deps
    const at = clock.now()
    const schoolYear = SchoolYear.current(toCalendarDate(at))
    const lookup = await taxonomy.lookup()
    const plan = await classroomPlan.plan()
    const planFor = (school: Inserted): SchoolPlan => {
      const { rows, skipped } = DefaultClassroomPlan.rowsFor({ school, lookup, plan })
      return { school, rows: rows.map((row) => ({ ...row, schoolId: school.id, schoolYear })), skipped }
    }

    let afterId = 0
    let processedCount = 0
    while (true) {
      const batch = await schools.withoutClassrooms({ schoolYear, afterId, limit: this.#batchSize })
      const last = batch.at(-1)
      if (last === undefined) return

      await this.#writeBatch(batch.map(planFor), at, tally)
      afterId = last.id
      processedCount += batch.length
      await reports.advance({ id: report.id, status: "importing", processedCount })
    }
  }

  /** Un lot dans une transaction ; refusé, il est rejoué établissement par établissement, chacun entier ou pas du tout. */
  async #writeBatch(batch: readonly SchoolPlan[], at: Date, tally: Tally): Promise<void> {
    for (const plan of batch) if (plan.rows.length === 0) count(tally, plan, "skip")
    const plans = batch.filter(({ rows }) => rows.length > 0)
    if (plans.length === 0) return

    const written = await this.#deps.transaction.attempt(() => this.#insert(plans, at))
    for (const plan of plans) {
      if (written.ok) count(tally, plan, "add")
      else await this.#writeOne(plan, at, tally)
    }
  }

  async #writeOne(plan: SchoolPlan, at: Date, tally: Tally): Promise<void> {
    const written = await this.#deps.transaction.attempt(() => this.#insert([plan], at))
    if (written.ok) count(tally, plan, "add")
    else tally.invalid([new ImportError({ path: plan.school.name, code: "write_failed" })])
  }

  /** Chaque classe reçoit son identifiant public ; son jeton de lien est tiré par la base (ADR-0085 §4.1). */
  #insert(plans: readonly SchoolPlan[], at: Date): Promise<number> {
    const rows = plans.flatMap((plan) => plan.rows).map((row) => ({ ...row, publicId: newPublicId() }))
    return this.#deps.classrooms.insertGenerated({ rows, at })
  }

  #finish(id: number, tally: Tally, status: "completed" | "failed"): Promise<boolean> {
    const details = { classrooms_created: 0, ...tally.details }
    const errors = tally.errors.slice(0, ImportKind.MAX_ERRORS)
    return this.#deps.reports.finish({ id, status, counts: tally.counts, details, errors, at: this.#deps.clock.now() })
  }

  async #audit({ id, importedById, kind }: ImportReport, { counts }: Tally): Promise<void> {
    await this.#deps.auditLog.record({
      action: "import.run",
      actorId: importedById,
      at: this.#deps.clock.now(),
      subjectType: "ImportReport",
      subjectId: id,
      metadata: {
        kind,
        status: "completed",
        total_count: counts.totalCount,
        imported_count: counts.importedCount,
        skipped_count: counts.skippedCount,
        error_count: counts.errorCount,
      },
    })
  }

  async #find(id: number): Promise<ImportReport> {
    const report = await this.#deps.reports.find({ id })
    if (report === null) throw new Error(`rapport introuvable : ${id}`)
    return report
  }
}

/** Dotés et sans classe à générer comptent leurs niveaux et séries sautés, comme à l'import. */
function count(tally: Tally, { rows, skipped }: SchoolPlan, outcome: Outcome): void {
  const added = outcome === "add"
  const details: Record<string, number> = { classrooms_created: added ? rows.length : 0 }
  if (skipped.levels.length > 0) details.skipped_levels = skipped.levels.length
  if (skipped.series.length > 0) details.skipped_series = skipped.series.length
  tally.add({ imported: added ? 1 : 0, details })
  if (!added) tally.skip()
}
