import { db, type ImportReportsTable, isUniqueViolation, jsonb, sql, transaction } from "@lnclass/db"
import { ImportError } from "@lnclass/domain/catalog/entities/import-error"
import { ImportFileReport } from "@lnclass/domain/catalog/entities/import-file-report"
import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import { ImportReport, type ImportStatus } from "@lnclass/domain/catalog/entities/import-report"
import type { ImportCounts, ImportDetails, ImportReportRepositoryPort } from "@lnclass/domain/catalog/ports/import-report-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable, Updateable } from "kysely"

// Les formes écrites en jsonb par ce dépôt, et par Rails avant lui.
type StoredError = { path: string; code: string; params?: Record<string, unknown> | null; file?: string | null }
type StoredFile = {
  name: string
  byte_size: number
  status?: string
  reason?: Pick<StoredError, "code" | "params"> | null
  imported?: number
  skipped?: number
  errors?: number
}

export class ImportReportRepository implements ImportReportRepositoryPort {
  /** Point de sauvegarde : un rapport du même type déjà en cours devient un conflit, sans casser la transaction du use case. */
  async create(input: {
    kind: string
    checksumSha256: string | null
    importedById: number
    at: Date
    files?: readonly ImportFileReport[]
    details?: ImportDetails
  }): Promise<Result<ImportReport>> {
    try {
      const row = await transaction(
        () =>
          db()
            .insertInto("import_reports")
            .values({
              ...heading(input),
              status: "queued",
              files: jsonb((input.files ?? []).map(dumpFile)),
              details: jsonb(input.details ?? {}),
            })
            .returningAll()
            .executeTakeFirstOrThrow(),
        { requiresNew: true },
      )
      return success(toEntity(row))
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      return failure("conflict", { kind: ["already_running"] })
    }
  }

  /** Un rapport sans fichier lu, refusé d'emblée (aucun import n'a tourné) : déjà terminé, sans rien à reprendre. */
  async recordRejection(input: {
    kind: string
    checksumSha256: string
    importedById: number
    at: Date
    errors: readonly ImportError[]
  }): Promise<ImportReport> {
    const row = await db()
      .insertInto("import_reports")
      .values({
        ...heading(input),
        status: "rejected",
        started_at: input.at,
        finished_at: input.at,
        import_errors: jsonb(input.errors.map((error) => error.toH())),
      })
      .returningAll()
      .executeTakeFirstOrThrow()
    return toEntity(row)
  }

  /** Un chargement est réussi quand le rapport est terminé sans refus ni erreur et a écrit son élément. */
  async lastLoadedChecksum({ kind, fileName }: { kind: string; fileName: string }): Promise<string | null> {
    const row = await db()
      .selectFrom("import_reports")
      .select("checksum_sha256")
      .where("kind", "=", kind)
      .where("status", "=", "completed")
      .where("error_count", "=", 0)
      .where("imported_count", ">", 0)
      .where(sql<boolean>`files @> ${jsonb([{ name: fileName }])}`)
      .orderBy("finished_at", "desc")
      .orderBy("id", "desc")
      .limit(1)
      .executeTakeFirst()
    return row?.checksum_sha256 ?? null
  }

  async failRunningNamed({ kind, prefix, at }: { kind: string; prefix: string; at: Date }): Promise<string[]> {
    const pattern = `${prefix.replace(/[\\%_]/g, "\\$&")}%`
    const rows = await db()
      .updateTable("import_reports")
      .set({ status: "failed", finished_at: at, updated_at: at })
      .where("kind", "=", kind)
      .where("status", "in", ImportReport.RUNNING)
      .where(sql<boolean>`jsonb_array_length(files) = 1 AND files->0->>'name' LIKE ${pattern}`)
      .returning("public_id")
      .execute()
    return rows.map((row) => row.public_id)
  }

  async find({ id }: { id: number }): Promise<ImportReport | null> {
    const row = await db().selectFrom("import_reports").selectAll().where("id", "=", id).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  async findByPublicId({ publicId }: { publicId: string }): Promise<ImportReport | null> {
    const row = await db().selectFrom("import_reports").selectAll().where("public_id", "=", publicId).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  /** Le dernier signe de vie d'un rapport en cours est son updated_at (rafraîchi par claim, resume et advance), pas son début. */
  async failStale({ kind, before, at }: { kind: string; before: Date; at: Date }): Promise<number> {
    const { numUpdatedRows } = await db()
      .updateTable("import_reports")
      .set({ status: "failed", finished_at: at, updated_at: at })
      .where("kind", "=", kind)
      .where((eb) =>
        eb.or([
          eb.and([eb("status", "in", ["validating", "importing"]), eb("updated_at", "<", before)]),
          eb.and([eb("status", "=", "queued"), eb("created_at", "<", before)]),
        ]),
      )
      .executeTakeFirst()
    return Number(numUpdatedRows)
  }

  claim({ id, at }: { id: number; at: Date }): Promise<boolean> {
    return change(id, ["queued"], { status: "validating", started_at: at, updated_at: at })
  }

  resume({ id, at }: { id: number; at: Date }): Promise<boolean> {
    return change(id, ["validating", "importing"], { started_at: at, updated_at: at })
  }

  advance(input: { id: number; status: "validating" | "importing"; processedCount: number; formatVersion?: number }): Promise<boolean> {
    return change(input.id, ImportReport.RUNNING, {
      status: input.status,
      processed_count: input.processedCount,
      format_version: input.formatVersion,
      updated_at: new Date(),
    })
  }

  finish(input: {
    id: number
    status: "completed" | "rejected" | "failed"
    counts: Partial<ImportCounts>
    details: ImportDetails
    errors: readonly ImportError[]
    at: Date
    files?: readonly ImportFileReport[] | null
  }): Promise<boolean> {
    return change(input.id, ImportReport.RUNNING, {
      status: input.status,
      total_count: input.counts.totalCount,
      imported_count: input.counts.importedCount,
      skipped_count: input.counts.skippedCount,
      error_count: input.counts.errorCount,
      details: jsonb(input.details),
      import_errors: jsonb(input.errors.slice(0, ImportKind.MAX_ERRORS).map((error) => error.toH())),
      finished_at: input.at,
      updated_at: input.at,
      files: input.files ? jsonb(input.files.map(dumpFile)) : undefined,
    })
  }
}

type Row = Selectable<ImportReportsTable>

/** Écriture conditionnelle : seul un rapport encore dans l'un de ces états est écrit. Une colonne undefined ne bouge pas. */
async function change(id: number, from: readonly ImportStatus[], values: Updateable<ImportReportsTable>): Promise<boolean> {
  const update = db().updateTable("import_reports").set(values).where("id", "=", id).where("status", "in", from)
  return (await update.executeTakeFirst()).numUpdatedRows === 1n
}

const heading = (input: { kind: string; checksumSha256: string | null; importedById: number; at: Date }) => ({
  public_id: newPublicId(),
  kind: input.kind,
  checksum_sha256: input.checksumSha256,
  imported_by_id: input.importedById,
  created_at: input.at,
  updated_at: input.at,
})

const toEntity = (row: Row): ImportReport =>
  new ImportReport({
    id: row.id,
    publicId: row.public_id,
    kind: row.kind,
    status: row.status as ImportStatus,
    formatVersion: row.format_version,
    totalCount: row.total_count,
    importedCount: row.imported_count,
    skippedCount: row.skipped_count,
    errorCount: row.error_count,
    processedCount: row.processed_count,
    details: row.details as ImportDetails,
    importErrors: (row.import_errors as StoredError[]).map(toError),
    importedById: row.imported_by_id,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    files: (row.files as StoredFile[]).map(toFile),
    createdAt: row.created_at,
  })

const toError = ({ path, code, params, file }: StoredError): ImportError =>
  new ImportError({ path, code, params: params ?? {}, file: file ?? null })

/** Le motif d'un fichier refusé est une ImportError sans chemin propre : son chemin est le fichier (« $ »). */
const dumpFile = (file: ImportFileReport): StoredFile => ({
  name: file.name,
  byte_size: file.byteSize,
  status: file.status,
  reason: file.reason && { code: file.reason.code, params: { ...file.reason.params } },
  imported: file.imported,
  skipped: file.skipped,
  errors: file.errors,
})

const toFile = ({ byte_size: byteSize, reason, ...file }: StoredFile): ImportFileReport =>
  new ImportFileReport({ ...file, byteSize, reason: reason ? toError({ ...reason, path: "$" }) : null })
