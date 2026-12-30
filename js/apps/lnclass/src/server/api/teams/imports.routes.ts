import { databaseTransaction } from "@lnclass/db"
import { ImportUploadInput, Upload } from "@lnclass/domain/catalog/dtos/import-upload-input"
import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import { ImportReport } from "@lnclass/domain/catalog/entities/import-report"
import { presence } from "@lnclass/domain/catalog/entities/ruby-text"
import { StartImport } from "@lnclass/domain/catalog/use-cases/start-import"
import { SchoolSelection } from "@lnclass/domain/school/dtos/school-selection"
import { systemClock } from "@lnclass/domain/shared/clock"
import {
  type ImportReportModel,
  type ImportRowModel,
  type ImportSelectionModel,
  type ImportStartedReply,
  type ImportsModel,
  ImportsQueryString,
  NewImportBody,
  type NewImportModel,
  type ShowImportModel,
} from "#contracts/teams/imports.ts"
import { t } from "#i18n/server.ts"
import { limitBody, MAX_BODY_BYTES, mediaType, readJson, readMultipart, readQuery } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { FORM_STATUSES, flashOf, notFound, sendErrors, sendResult } from "#server/http/responses.ts"
import {
  type ImportReportErrorRow,
  ImportReportQuery,
  type ImportReportRow,
} from "#server/infrastructure/catalog/queries/import-report-query.ts"
import { ImportReportsQuery, type ImportReportsRow } from "#server/infrastructure/catalog/queries/import-reports-query.ts"
import { ReferentialOptionsQuery } from "#server/infrastructure/catalog/queries/referential-options-query.ts"
import { ImportFileStore } from "#server/infrastructure/catalog/repositories/import-file-store.ts"
import { ImportQueue } from "#server/infrastructure/catalog/repositories/import-queue.ts"
import { ImportReportRepository } from "#server/infrastructure/catalog/repositories/import-report-repository.ts"
import { CodeRegenerationPreviewQuery } from "#server/infrastructure/school/queries/code-regeneration-preview-query.ts"
import { SchoolOptionsQuery } from "#server/infrastructure/school/queries/school-options-query.ts"

const SELECTION = "selection"

const rowModel = (row: ImportReportsRow): ImportRowModel => ({
  publicId: row.publicId,
  kind: row.kind,
  filename: row.filename,
  fileCount: row.fileCount,
  status: row.status,
  importedCount: row.importedCount,
  skippedCount: row.skippedCount,
  errorCount: row.errorCount,
  importedByName: row.importedByName,
  createdAt: row.createdAt.toISOString(),
})

const reasonModel = ({ code, params }: ImportReportErrorRow) => ({ code, params })

function reportModel(row: ImportReportRow): ImportReportModel {
  const { [SELECTION]: _, ...details } = row.details
  return {
    ...rowModel(row),
    finishedAt: row.finishedAt?.toISOString() ?? null,
    totalCount: row.totalCount,
    processedCount: row.processedCount,
    isStalled: isStalled(row),
    details,
    importErrors: row.importErrors.map((error) => ({ ...reasonModel(error), path: error.path, file: error.file })),
    files: row.files.map(({ name, status, reason, imported, skipped, errors }) => ({
      name,
      status,
      reason: reason && reasonModel(reason),
      imported,
      skipped,
      errors,
    })),
  }
}

/** ADR-0096 §4.3 : une tâche tuée net ne laisse aucune trace ; son rapport se dit bloqué sans attendre un nouveau lancement. */
const isStalled = ({ status, updatedAt }: ImportReportRow): boolean =>
  (ImportReport.RUNNING as readonly string[]).includes(status) && updatedAt.getTime() < Date.now() - StartImport.STALE_AFTER * 1000

/** UDR-0105 : une régénération de masse nomme sa sélection (DRENA, établissement) ; jamais un code. */
async function selectionOf({ kind, details }: ImportReportRow): Promise<ImportSelectionModel | null> {
  if (!(ImportKind.CODE_REGENERATIONS as readonly string[]).includes(kind)) return null
  const raw = details[SELECTION]
  const selection = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {}
  return { selection, scope: await new CodeRegenerationPreviewQuery().scope(SchoolSelection.from(selection)) }
}

async function referential(): Promise<NonNullable<NewImportModel["referential"]>> {
  const { levels, seriesByLevel, materials } = await new ReferentialOptionsQuery().call()
  return {
    levels: levels.map(({ id, name }) => ({ name, series: (seriesByLevel.get(id) ?? []).map((series) => series.name) })),
    materials: materials.map(({ name, shortname }) => ({ name, shortname })),
  }
}

/** Le type de l'adresse, sinon celui du formulaire, et les fichiers envoyés ; tout ce qui n'est pas un fichier téléversé est ignoré. */
async function readUpload(c: AppContext): Promise<{ kind: unknown; files: Upload[] }> {
  const asked = presence(readQuery(c, ImportsQueryString).kind ?? "")
  if (mediaType(c) !== "multipart/form-data") return { kind: asked ?? (await readJson(c, NewImportBody)).kind, files: [] }
  const form = await readMultipart(c)
  return {
    kind: asked ?? form.fields.kind,
    files: form.files("files[]").map(({ bytes, filename }) => new Upload({ content: bytes, filename })),
  }
}

const isKnown = (kind: unknown): kind is string => typeof kind === "string" && ImportKind.isValid(kind)

export default (router: Router): void => {
  router.get("/api/teams/imports", team(), async (c) => {
    const asked = readQuery(c, ImportsQueryString).kind
    const kind = asked !== undefined && ImportKind.REPORT_KINDS.includes(asked) ? asked : null
    return c.json<ImportsModel>({ kind, imports: (await new ImportReportsQuery().call({ kind })).map(rowModel) })
  })

  router.get("/api/teams/imports/new", team(), async (c) => {
    const { kind } = readQuery(c, ImportsQueryString)
    if (!isKnown(kind)) return notFound(c)
    return c.json<NewImportModel>({
      kind,
      referential: kind === "course_tree" ? await referential() : null,
      drenas: kind === "schools" ? (await new SchoolOptionsQuery().drenas()).map(({ slug, name }) => ({ slug, name })) : null,
    })
  })

  router.post("/api/teams/imports", team(), limitBody(MAX_BODY_BYTES), async (c) => {
    const { kind, files } = await readUpload(c)
    if (!isKnown(kind)) return notFound(c)
    const dto = new ImportUploadInput({ kind, files })
    const start = new StartImport({
      reports: new ImportReportRepository(),
      files: new ImportFileStore(),
      queue: new ImportQueue(),
      transaction: databaseTransaction,
      clock: systemClock,
    })
    const result = await start.call({ actor: c.var.actor, dto })
    // Le rapport est en échec, rien n'a été importé : le formulaire le dit et reste ouvert.
    if (!result.ok && result.code === "unavailable")
      return sendErrors(c, { base: [t("teams.imports.create.unavailable")] }, FORM_STATUSES.unavailable)
    return sendResult(
      c,
      result,
      async ({ publicId }): Promise<ImportStartedReply> => {
        const row = await new ImportReportQuery().call({ publicId })
        if (row === null) throw new Error("rapport d'import introuvable juste après sa création")
        const flash = flashOf({ notice: t("teams.imports.create.started") })
        return { redirect: `/teams/imports/${publicId}`, ...(flash && { flash }), import: reportModel(row) }
      },
      { input: dto },
    )
  })

  router.get("/api/teams/imports/:public_id", team(), async (c) => {
    const row = await new ImportReportQuery().call({ publicId: c.req.param("public_id") })
    if (row === null) return notFound(c)
    const regeneration = await selectionOf(row)
    return sendResult(
      c,
      ImportKind.authorizeReport({ kind: row.kind, actor: c.var.actor }),
      (): ShowImportModel => ({
        import: reportModel(row),
        regeneration,
      }),
    )
  })
}
