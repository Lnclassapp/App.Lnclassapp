import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Failure, failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { ImportContext } from "../entities/import-context.ts"
import { ImportError, type ImportErrorParams } from "../entities/import-error.ts"
import type { ImportFile } from "../entities/import-file.ts"
import { ImportFileReport } from "../entities/import-file-report.ts"
import { ImportItem } from "../entities/import-item.ts"
import { type ImportDefinition, ImportKind } from "../entities/import-kind.ts"
import type { ImportReport } from "../entities/import-report.ts"
import { type Hash, isHash, squish, toArray } from "../entities/ruby-text.ts"
import { NOT_DRAFT } from "../ports/content-tree-writer-port.ts"
import type { ImportFileStorePort } from "../ports/import-file-store-port.ts"
import type { ImportCounts, ImportReportRepositoryPort } from "../ports/import-report-repository-port.ts"
import type { ImportSchemaPort } from "../ports/import-schema-port.ts"
import type { Importer, ImportWritten } from "./importer.ts"
import { parseJson } from "./parse-json.ts"

const ROOT_PATH = "$"
const PROGRESS_EVERY = 100

type FileCounts = { imported: number; skipped: number; errors: number }

/**
 * Compteurs d'un import, au total et par fichier ; un élément en erreur compte une fois, quel que soit son nombre d'erreurs. Sans fichier
 * (génération des classes, ADR-0056), seuls les totaux avancent.
 */
export class Tally {
  readonly errors: ImportError[] = []
  readonly details: Record<string, number> = {}
  readonly #totals: FileCounts = { imported: 0, skipped: 0, errors: 0 }
  readonly #perFile = new Map<number, FileCounts>()

  get counts(): ImportCounts {
    const { imported, skipped, errors } = this.#totals
    return { totalCount: imported + skipped + errors, importedCount: imported, skippedCount: skipped, errorCount: errors }
  }

  fileCounts(index: number): Readonly<FileCounts> {
    return this.#perFile.get(index) ?? { imported: 0, skipped: 0, errors: 0 }
  }

  /** items : les éléments écrits, pour compter chacun dans son fichier. */
  add(written: ImportWritten, items: readonly { readonly fileIndex: number }[] = []): void {
    this.#totals.imported += written.imported
    for (const { fileIndex } of items) this.#countFile(fileIndex, "imported")
    for (const [key, added] of Object.entries(written.details)) this.details[key] = (this.details[key] ?? 0) + added
  }

  skip(fileIndex: number | null = null): void {
    this.#totals.skipped += 1
    this.#countFile(fileIndex, "skipped")
  }

  invalid(errors: readonly ImportError[], fileIndex: number | null = null): void {
    this.#totals.errors += 1
    this.note(errors)
    this.#countFile(fileIndex, "errors")
  }

  /** Erreurs d'un fichier refusé : notées au rapport, sans élément compté. */
  note(errors: readonly ImportError[]): void {
    for (const error of errors) this.errors.push(error)
  }

  #countFile(fileIndex: number | null, counter: keyof FileCounts): void {
    if (fileIndex === null) return
    const counts = this.fileCounts(fileIndex)
    this.#perFile.set(fileIndex, { ...counts, [counter]: counts[counter] + 1 })
  }
}

/** Un fichier de l'envoi : son nom d'affichage, sa taille, et soit son document lu, soit les erreurs qui le refusent. */
type FileSource = { readonly index: number; readonly name: string; readonly byteSize: number }
type Readable = FileSource & {
  readonly rejection: null
  readonly document: Hash
  readonly version: number
  readonly target: unknown
  readonly malformed: boolean
  /** Les erreurs de schéma, par rang d'élément. */
  readonly schemaErrors: ReadonlyMap<number, readonly ImportError[]>
}
type Source = Readable | (FileSource & { readonly rejection: readonly ImportError[] })

/** Un élément validé et son fichier, que le moteur suit jusqu'à l'écriture. */
type Tracked<Plan> = { readonly item: ImportItem<Plan>; readonly fileIndex: number }

type Dependencies<Data extends object, Plan> = {
  adapter: Importer<Data, Plan>
  reports: ImportReportRepositoryPort
  files: ImportFileStorePort
  schema: ImportSchemaPort
  users: UserRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  clock: Clock
}

/**
 * Moteur d'import partiel d'un envoi de 1 à N fichiers : refus par fichier, validation de tout l'envoi, doublons, écriture par lots rejoués,
 * bilan par fichier (ADR-0039, 0068, 0113, 0116).
 */
export class RunImport<Data extends object = Record<string, unknown>, Plan = unknown> {
  static readonly Tally = Tally
  readonly #deps: Dependencies<Data, Plan>

  constructor(deps: Dependencies<Data, Plan>) {
    this.#deps = deps
  }

  /**
   * → le rapport (completed ou rejected) | conflict (déjà pris par une autre tâche) | forbidden (droit retiré : failed). Une exception
   * imprévue passe le rapport failed, puis remonte à la tâche.
   */
  async call({ reportId }: { reportId: number }): Promise<Result<ImportReport | null>> {
    const { reports, clock } = this.#deps
    if (!(await reports.claim({ id: reportId, at: clock.now() }))) return failure("conflict", { base: ["already_claimed"] })

    const run = new Run(this.#deps, reportId)
    try {
      return await run.call()
    } catch (error) {
      await run.finish("failed", [])
      throw error
    }
  }
}

/** Un seul passage du moteur, avec ses compteurs. */
class Run<Data extends object, Plan> {
  readonly #deps: Dependencies<Data, Plan>
  readonly #id: number
  readonly #tally = new Tally()
  #sources: readonly Source[] = []
  #multiple = false

  constructor(deps: Dependencies<Data, Plan>, id: number) {
    this.#deps = deps
    this.#id = id
  }

  async call(): Promise<Result<ImportReport | null>> {
    const { reports, users } = this.#deps
    const report = await reports.find({ id: this.#id })
    if (report === null) throw new Error(`rapport d'import introuvable : ${this.#id}`)

    const kind = ImportKind.fetch(report.kind)
    const authorId = report.importedById
    const actor = authorId === null ? null : await users.actorFor({ userId: authorId })
    // Le droit du type est vérifié à nouveau au lancement : un rôle retiré entre-temps fait échouer l'import.
    if (authorId === null || !kind.authorize({ actor }).ok) {
      await this.finish("failed", [])
      return failure("forbidden")
    }

    this.#sources = await this.#readSources(report, kind)
    const readable = this.#sources.filter((source) => source.rejection === null)
    const rejections = this.#sources.flatMap((source) => source.rejection ?? [])
    const [first] = readable
    if (first === undefined) return this.#close(report, "rejected", rejections)

    await reports.advance({ id: this.#id, status: "validating", processedCount: 0, formatVersion: kind.version })
    const count = readable.reduce((sum, source) => sum + rootsOf(source, kind).length, 0)
    if (count > kind.maxRoots) {
      const error = this.#error(null, kind.rootsKey, "too_many_roots", { max: kind.maxRoots, count })
      return this.#close(report, "rejected", [error])
    }

    const context = await this.#deps.adapter.prepare({ target: first.target })
    this.#tally.note(rejections)
    await this.#write(authorId, this.#withoutCrossFileDuplicates(await this.#validateRoots(kind, readable, context)))
    return this.#close(report, "completed", this.#tally.errors)
  }

  /** Au-delà de MAX_ERRORS erreurs, seul errorCount avance. Le bilan des fichiers n'est écrit que s'ils ont été lus. */
  async finish(status: "completed" | "rejected" | "failed", errors: readonly ImportError[]): Promise<void> {
    await this.#deps.reports.finish({
      id: this.#id,
      status,
      counts: this.#tally.counts,
      details: this.#tally.details,
      errors: errors.slice(0, ImportKind.MAX_ERRORS),
      at: this.#deps.clock.now(),
      files: this.#sources.length === 0 ? null : this.#sources.map((source) => this.#fileReport(source)),
    })
  }

  /** rejected : le rejet de tout l'envoi, sans aucune écriture ni élément compté. */
  async #close(
    report: ImportReport,
    status: "completed" | "rejected",
    errors: readonly ImportError[],
  ): Promise<Result<ImportReport | null>> {
    const { auditLog, clock, reports } = this.#deps
    await this.finish(status, errors)
    const { totalCount, importedCount, skippedCount, errorCount } = this.#tally.counts
    await auditLog.record({
      action: "import.run",
      actorId: report.importedById,
      at: clock.now(),
      subjectType: "ImportReport",
      subjectId: this.#id,
      metadata: {
        kind: report.kind,
        status,
        total_count: totalCount,
        imported_count: importedCount,
        skipped_count: skippedCount,
        error_count: errorCount,
      },
    })
    return success(await reports.find({ id: this.#id }))
  }

  async #readSources(report: ImportReport, kind: ImportDefinition): Promise<Source[]> {
    const files = await this.#deps.files.read({ reportId: this.#id })
    this.#multiple = files.length > 1
    const sources: Source[] = []
    for (const [index, file] of files.entries()) {
      const source = { index, name: report.files[index]?.name ?? file.name, byteSize: Buffer.byteLength(file.content) }
      sources.push(await this.#check(source, file, kind))
    }
    return sources
  }

  /** JSON, enveloppe, schéma de la racine, cible. Un fichier en défaut est refusé seul ; ses éléments ne sont pas comptés (ADR-0068). */
  async #check(source: FileSource, file: ImportFile, kind: ImportDefinition): Promise<Source> {
    const document = read(file.content)
    if (document === UNREADABLE) return { ...source, rejection: [this.#error(source, ROOT_PATH, "json_invalid")] }
    if (!isHash(document) || document.format !== kind.format) {
      return { ...source, rejection: [this.#formatMismatch(source, document, kind)] }
    }
    const version = DECIMAL_VERSION.test(file.content) ? null : document.version
    if (typeof version !== "number" || !kind.accepts(version)) return { ...source, rejection: [this.#versionError(source, version, kind)] }

    const rejection: ImportError[] = []
    const schemaErrors = new Map<number, ImportError[]>()
    for (const found of await this.#deps.schema.validate({ format: kind.format, version, document })) {
      const rank = rootIndex(found.path, kind)
      const errors = rank === null ? rejection : (schemaErrors.get(rank) ?? [])
      errors.push(found.with({ file: this.#fileName(source) }))
      if (rank !== null) schemaErrors.set(rank, errors)
    }
    if (rejection.length > 0) return { ...source, rejection }

    const target = await this.#deps.adapter.resolveTarget({ document })
    if (!target.ok) {
      const value = kind.targetKey === null ? null : (document[kind.targetKey] ?? null)
      return { ...source, rejection: [this.#error(source, kind.targetKey ?? ROOT_PATH, "unknown_target", { value })] }
    }
    return { ...source, rejection: null, document, version, target: target.value, malformed: file.malformed ?? false, schemaErrors }
  }

  /** Le format reçu, s'il est un texte, permet à l'écran de nommer l'import auquel le fichier appartient. */
  #formatMismatch(source: FileSource, document: unknown, kind: ImportDefinition): ImportError {
    const received = isHash(document) ? document.format : null
    const params = { expected: kind.format, ...(typeof received === "string" && { received }) }
    return this.#error(source, "format", "format_mismatch", params)
  }

  /** Un format que ce type a lu et ne lit plus est retiré (ADR-0116 §4.1) : l'équipe doit passer à la version courante. */
  #versionError(source: FileSource, received: unknown, kind: ImportDefinition): ImportError {
    const retired =
      typeof received === "number" && Number.isInteger(received) && received >= ImportKind.VERSION && received <= kind.version - 1
    return retired
      ? this.#error(source, "version", "format_retired", { expected: kind.version, received })
      : this.#error(source, "version", "version_unsupported", { expected: kind.version })
  }

  /**
   * Tout l'envoi est validé avant la moindre écriture. Un doublon de la base, ou d'un élément plus haut dans le même fichier, est ignoré ;
   * la progression compte les éléments de tous les fichiers.
   */
  async #validateRoots(kind: ImportDefinition, readable: readonly Readable[], context: ImportContext<Data>): Promise<Tracked<Plan>[]> {
    const kept: Tracked<Plan>[] = []
    let processed = 0
    for (const source of readable) {
      // Comme en Ruby, un texte qui n'est pas en UTF-8 fait échouer l'import : rien n'est écrit avec des lettres perdues.
      if (source.malformed) throw new Error(`fichier d'import qui n'est pas en UTF-8 : ${source.index}`)
      const seen = new Set<string | null>()
      // Un envoi peut mêler des fichiers de deux versions : l'adaptateur lit celle du fichier de l'élément.
      const own = context.with({ data: { ...context.data, version: source.version } })
      for (const [index, root] of rootsOf(source, kind).entries()) {
        const item = await this.#verdict(source, root, index, `${kind.rootsKey}[${index}]`, own)
        processed += 1
        if (processed % PROGRESS_EVERY === 0) {
          await this.#deps.reports.advance({ id: this.#id, status: "validating", processedCount: processed })
        }
        if (!item.isValid) this.#tally.invalid(item.errors, source.index)
        else if ((item.key !== null && context.existingKeys.has(item.key)) || seen.has(item.key)) this.#tally.skip(source.index)
        else kept.push({ item, fileIndex: source.index })
        if (item.isValid) seen.add(item.key)
      }
    }
    return kept
  }

  /** Une erreur de schéma dispense l'adaptateur de valider un élément mal formé. */
  async #verdict(source: Readable, root: unknown, index: number, path: string, context: ImportContext<Data & { version: number }>) {
    const schemaErrors = source.schemaErrors.get(index)
    if (schemaErrors) return new ImportItem<Plan>({ path, errors: schemaErrors })

    const item = await this.#deps.adapter.validateRoot({ root, path, context })
    return this.#multiple ? item.with({ errors: item.errors.map((error) => error.with({ file: source.name })) }) : item
  }

  /** Le même élément dans deux fichiers d'un envoi : sans doute deux versions ; aucun n'est écrit (ADR-0068). */
  #withoutCrossFileDuplicates(tracked: readonly Tracked<Plan>[]): Tracked<Plan>[] {
    const filesByKey = new Map<string | null, Set<number>>()
    for (const { item, fileIndex } of tracked) filesByKey.set(item.key, (filesByKey.get(item.key) ?? new Set()).add(fileIndex))
    return tracked.filter(({ item, fileIndex }) => {
      const other = [...(filesByKey.get(item.key) ?? [])].find((index) => index !== fileIndex)
      if (other === undefined) return true

      const params = { other: this.#sources[other]?.name }
      this.#tally.invalid([this.#error(this.#sources[fileIndex], item.path, "duplicate_in_files", params)], fileIndex)
      return false
    })
  }

  /** Par lots de BATCH_SIZE ; un lot refusé est rejoué élément par élément, chacun entier ou pas du tout. */
  async #write(authorId: number, tracked: readonly Tracked<Plan>[]): Promise<void> {
    const { reports, transaction, adapter, clock } = this.#deps
    await reports.advance({ id: this.#id, status: "importing", processedCount: 0 })
    const at = clock.now()
    for (let done = 0; done < tracked.length; done += ImportKind.BATCH_SIZE) {
      const batch = tracked.slice(done, done + ImportKind.BATCH_SIZE)
      const written = await transaction.attempt(() => adapter.write({ items: batch.map(({ item }) => item), authorId, at }))
      if (written.ok) this.#tally.add(written.value, batch)
      else for (const entry of batch) await this.#writeOne(authorId, entry, at)
      await reports.advance({ id: this.#id, status: "importing", processedCount: done + batch.length })
    }
  }

  async #writeOne(authorId: number, entry: Tracked<Plan>, at: Date): Promise<void> {
    const { transaction, adapter } = this.#deps
    const written = await transaction.attemptWithCause(() => adapter.write({ items: [entry.item], authorId, at }))
    if (written.ok) this.#tally.add(written.value, [entry])
    else this.#tally.invalid([this.#writeError(entry, written)], entry.fileIndex)
  }

  /**
   * Une leçon publiée entre la validation et l'écriture : l'écrivain le dit par le nom de l'exception, le moteur rend la même raison que la
   * validation (ADR-0116 §4.4) au lieu d'un échec d'écriture générique.
   */
  #writeError({ item, fileIndex }: Tracked<Plan>, written: Failure): ImportError {
    const source = this.#sources[fileIndex]
    const { exception: [exception] = [], constraint: [constraint] = [] } = written.errors
    const name = planName(item.plan)
    if (typeof exception === "string" && exception.split("::").at(-1) === NOT_DRAFT && name !== null) {
      return this.#error(source, item.path, "lesson_already_published", { course: squish(name) })
    }
    // La classe de l'exception et le nom de la contrainte refusée, s'ils sont connus : de quoi trouver la cause sans donnée.
    return this.#error(source, item.path, "write_failed", { ...(exception && { exception }), ...(constraint && { constraint }) })
  }

  #fileReport(source: Source): ImportFileReport {
    const { name, byteSize } = source
    if (source.rejection === null) return new ImportFileReport({ name, byteSize, status: "read", ...this.#tally.fileCounts(source.index) })

    const reason = source.rejection[0]?.with({ path: ROOT_PATH, file: null }) ?? null
    return new ImportFileReport({ name, byteSize, status: "rejected", reason })
  }

  /** L'erreur nomme son fichier dès que l'envoi en compte plusieurs. */
  #error(source: FileSource | null | undefined, path: string, code: string, params: ImportErrorParams = {}): ImportError {
    return new ImportError({ path, code, params, file: source ? this.#fileName(source) : null })
  }

  #fileName(source: FileSource): string | null {
    return this.#multiple ? source.name : null
  }
}

const UNREADABLE = Symbol("illisible")
/** « 3.0 » ou « 3e0 » n'est pas un entier pour Ruby ; JavaScript n'en garde aucune trace une fois le fichier lu. */
const DECIMAL_VERSION = /"version"\s*:\s*-?\d+(?:\.\d|e)/i
function read(raw: string): unknown {
  try {
    return parseJson(raw)
  } catch (error) {
    if (error instanceof SyntaxError) return UNREADABLE
    throw error
  }
}

const rootsOf = (source: Readable, kind: ImportDefinition): readonly unknown[] => toArray(source.document[kind.rootsKey])

/** « schools[412].type » → 412 ; null pour une erreur de l'enveloppe. */
function rootIndex(path: string, kind: ImportDefinition): number | null {
  const rank = path.startsWith(`${kind.rootsKey}[`) ? /^\[(\d+)\]/.exec(path.slice(kind.rootsKey.length))?.[1] : undefined
  return rank === undefined ? null : Number(rank)
}

const planName = (plan: unknown): string | null =>
  typeof plan === "object" && plan !== null && "name" in plan && typeof plan.name === "string" ? plan.name : null
