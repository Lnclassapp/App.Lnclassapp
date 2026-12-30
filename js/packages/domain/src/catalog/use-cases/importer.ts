import type { Result } from "../../shared/result.ts"
import type { ImportContext } from "../entities/import-context.ts"
import type { ImportItem } from "../entities/import-item.ts"
import type { Hash } from "../entities/ruby-text.ts"

export type ImportWritten = { readonly imported: number; readonly details: Readonly<Record<string, number>> }

/** Contrat d'un adaptateur d'import, que RunImport pilote ; chaque adaptateur porte son KIND. */
export interface Importer<Data extends object = Record<string, unknown>, Plan = unknown> {
  /** Cible de l'enveloppe (DRENA, cours, fiche) résolue par son slug, null sans cible ; not_found si elle est inconnue. */
  resolveTarget(input: { document: Hash }): Promise<Result<unknown>>
  /** Référentiels et clés existantes, chargés une fois. */
  prepare(input: { target: unknown }): Promise<ImportContext<Data>>
  /** N'écrit rien. context.data.version : la version du fichier de l'élément. */
  validateRoot(input: { root: unknown; path: string; context: ImportContext<Data & { version: number }> }): Promise<ImportItem<Plan>>
  /** Appelé dans une transaction ; lève si la base refuse. */
  write(input: { items: readonly ImportItem<Plan>[]; authorId: number; at: Date }): Promise<ImportWritten>
}
