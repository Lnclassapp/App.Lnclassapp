import { ImportReportsQuery, type ImportReportsRow } from "./import-reports-query.ts"

/** Une erreur telle que RunImport l'a notée : chemin JSON, motif, valeurs du message, fichier d'un envoi multiple. */
export type ImportReportErrorRow = { path: string; code: string; params: Record<string, unknown>; file: string | null }
/** Le bilan d'un fichier (ADR-0068) ; reason : le motif d'un fichier refusé, sinon null. */
export type ImportReportFileRow = {
  name: string
  status: string
  reason: ImportReportErrorRow | null
  imported: number | null
  skipped: number | null
  errors: number | null
}
export type ImportReportRow = ImportReportsRow & {
  updatedAt: Date
  processedCount: number
  details: Record<string, unknown>
  importErrors: ImportReportErrorRow[]
  files: ImportReportFileRow[]
}

type RawError = { path: string; code: string; params?: Record<string, unknown> | null; file?: string | null }
type RawFile = {
  name: string
  status: string
  reason?: Pick<RawError, "code" | "params"> | null
  imported?: number
  skipped?: number
  errors?: number
}

const errorRow = ({ path, code, params, file = null }: RawError): ImportReportErrorRow => ({ path, code, params: params ?? {}, file })
const fileRow = ({
  name,
  status,
  reason,
  imported = undefined,
  skipped = undefined,
  errors = undefined,
}: RawFile): ImportReportFileRow => ({
  name,
  status,
  reason: reason ? errorRow({ path: "$", code: reason.code, params: reason.params ?? null }) : null,
  imported: imported ?? null,
  skipped: skipped ?? null,
  errors: errors ?? null,
})

/** Un rapport d'import pour l'écran de suivi : statut, progression, dernier signe de vie, compteurs, détails et erreurs localisées. */
export class ImportReportQuery {
  async call({ publicId }: { publicId: string }): Promise<ImportReportRow | null> {
    const row = await ImportReportsQuery.reports()
      .where("import_reports.public_id", "=", publicId)
      .select([
        "import_reports.updated_at as updatedAt",
        "import_reports.processed_count as processedCount",
        "import_reports.details",
        "import_reports.import_errors as importErrors",
        "import_reports.files",
      ])
      .$narrowType<{ details: Record<string, unknown>; importErrors: RawError[]; files: RawFile[] }>()
      .executeTakeFirst()
    if (!row) return null
    return { ...row, importErrors: row.importErrors.map(errorRow), files: row.files.map(fileRow) }
  }
}
