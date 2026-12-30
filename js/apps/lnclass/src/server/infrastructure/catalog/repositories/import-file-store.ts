import { isUtf8 } from "node:buffer"
import { db } from "@lnclass/db"
import type { Upload } from "@lnclass/domain/catalog/dtos/import-upload-input"
import type { ImportFile } from "@lnclass/domain/catalog/entities/import-file"
import type { ImportFileStorePort } from "@lnclass/domain/catalog/ports/import-file-store-port"
import { fileStore } from "#server/infrastructure/shared/file-store.ts"

const CONTENT_TYPE = "application/json"
const sourcesOf = (reportId: number) => ({ recordType: "Orm::ImportReport", recordId: reportId, name: "sources" }) as const

/** Les fichiers d'un import, en pièces jointes du rapport sur le service de stockage, jamais sous tmp/. */
export class ImportFileStore implements ImportFileStorePort {
  /** Le nom du client n'est qu'une métadonnée du blob : la clé de stockage est aléatoire. */
  async attach({ reportId, files }: { reportId: number; files: readonly Upload[] }): Promise<void> {
    await requireReport(reportId)
    if (files.length === 0) return
    await fileStore.append({
      ...sourcesOf(reportId),
      files: files.map(({ content, filename }) => ({
        data: content,
        filename,
        contentType: CONTENT_TYPE,
        metadata: { analyzed: true },
        identify: true,
      })),
    })
  }

  /** Relus dans l'ordre où ils ont été attachés, qui est l'ordre d'envoi. Une marque d'ordre des octets reste : Ruby la garde aussi. */
  async read({ reportId }: { reportId: number }): Promise<ImportFile[]> {
    await requireReport(reportId)
    const files: ImportFile[] = []
    for (const file of await fileStore.list(sourcesOf(reportId))) {
      const bytes = await fileStore.download(file)
      const content = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes)
      files.push({ name: file.filename, content, ...(!isUtf8(bytes) && { malformed: true }) })
    }
    return files
  }
}

const requireReport = async (id: number): Promise<void> => {
  await db().selectFrom("import_reports").select("id").where("id", "=", id).executeTakeFirstOrThrow()
}
