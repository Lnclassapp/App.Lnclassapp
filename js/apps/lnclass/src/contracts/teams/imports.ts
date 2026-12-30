import { z } from "zod"

/** Une ligne du tableau des imports. */
export type ImportRowModel = {
  publicId: string
  kind: string
  /** Le premier fichier de l'envoi ; null sans fichier (génération des classes, régénérations). */
  filename: string | null
  fileCount: number
  status: string
  importedCount: number
  skippedCount: number
  errorCount: number
  importedByName: string
  createdAt: string
}
export type ImportsModel = { kind: string | null; imports: ImportRowModel[] }

/** Une erreur telle que le moteur l'a notée : l'écran en fait une phrase. */
export type ImportReasonModel = { code: string; params: Record<string, unknown> }
export type ImportErrorModel = ImportReasonModel & { path: string; file: string | null }
/** Le bilan d'un fichier ; reason : le motif d'un fichier refusé. */
export type ImportFileModel = {
  name: string
  status: string
  reason: ImportReasonModel | null
  imported: number | null
  skipped: number | null
  errors: number | null
}
/** Le rapport d'un import et son suivi, relu chaque seconde tant qu'il tourne. */
export type ImportReportModel = ImportRowModel & {
  finishedAt: string | null
  totalCount: number
  processedCount: number
  /** En cours, mais sans signe de vie depuis la limite des imports (ADR-0096). */
  isStalled: boolean
  /** Sans la sélection d'une régénération, qui se lit dans le sous-titre. */
  details: Record<string, unknown>
  importErrors: ImportErrorModel[]
  files: ImportFileModel[]
}
/** La sélection d'une régénération de masse, et les noms qu'elle désigne ; jamais un code. */
export type ImportSelectionModel = {
  selection: Record<string, unknown>
  scope: { drenaName: string | null; schoolName: string | null }
}
export type ShowImportModel = { import: ImportReportModel; regeneration: ImportSelectionModel | null }

export type ImportReferentialModel = {
  levels: { name: string; series: string[] }[]
  materials: { name: string; shortname: string }[]
}
/** referential : les noms acceptés par les fiches de cours ; drenas : les slugs que citent les établissements ; null pour les autres types. */
export type NewImportModel = {
  kind: string
  referential: ImportReferentialModel | null
  drenas: { slug: string; name: string }[] | null
}

export const ImportsQueryString = z.object({ kind: z.string().optional() })
/** Sans fichier choisi, le formulaire arrive en JSON. Un type qui n'est pas un texte est un type inconnu : 404, pas 400. */
export const NewImportBody = z.object({ kind: z.unknown().optional() })
/** L'écran remplace la fenêtre par le suivi ; sans elle, `redirect` mène au rapport. */
export type ImportStartedReply = { redirect: string; import: ImportReportModel }
