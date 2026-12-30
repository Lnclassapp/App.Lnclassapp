import type { Upload } from "../dtos/import-upload-input.ts"
import type { ImportFile } from "../entities/import-file.ts"

/** Conservation des fichiers importés avec leur rapport, relus par l'import, jamais sur disque. */
export interface ImportFileStorePort {
  /** Dans l'ordre d'envoi. */
  attach(input: { reportId: number; files: readonly Upload[] }): Promise<void>
  /** Dans l'ordre d'envoi (contenu JSON brut, en UTF-8, marque d'ordre des octets comprise). */
  read(input: { reportId: number }): Promise<readonly ImportFile[]>
}
