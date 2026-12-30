import { db, sql } from "@lnclass/db"

/** filename : le premier fichier de l'envoi, null sans fichier ; fileCount : 0 pour une génération des classes. */
export type ImportReportsRow = {
  publicId: string
  kind: string
  filename: string | null
  status: string
  totalCount: number
  importedCount: number
  skippedCount: number
  errorCount: number
  importedByName: string
  createdAt: Date
  finishedAt: Date | null
  fileCount: number
}

// Les noms des fichiers sont gardés dans le rapport (ADR-0068) : aucune jointure sur les pièces jointes.
const FILENAME = sql<string | null>`import_reports.files->0->>'name'`

/** Les rapports d'import et leurs colonnes de liste, communes à l'écran d'un rapport. */
const reports = () =>
  db()
    .selectFrom("import_reports")
    .innerJoin("users", "users.id", "import_reports.imported_by_id")
    .select([
      "import_reports.public_id as publicId",
      "import_reports.kind",
      FILENAME.as("filename"),
      "import_reports.status",
      "import_reports.total_count as totalCount",
      "import_reports.imported_count as importedCount",
      "import_reports.skipped_count as skippedCount",
      "import_reports.error_count as errorCount",
      sql<string>`users.first_name || ' ' || users.last_name`.as("importedByName"),
      "import_reports.created_at as createdAt",
      "import_reports.finished_at as finishedAt",
      sql<number>`jsonb_array_length(import_reports.files)`.as("fileCount"),
    ])

/** Rapports d'import récents, filtrables par type, avec le fichier et l'auteur. */
export class ImportReportsQuery {
  static readonly FILENAME = FILENAME
  static readonly reports = reports

  async call({ kind = null, limit = 50 }: { kind?: string | null; limit?: number } = {}): Promise<ImportReportsRow[]> {
    let scope = reports()
    if (kind !== null) scope = scope.where("import_reports.kind", "=", kind)
    return scope.orderBy("import_reports.created_at", "desc").orderBy("import_reports.id", "desc").limit(limit).execute()
  }
}
