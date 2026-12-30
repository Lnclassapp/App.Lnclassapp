import type { ImportFileModel } from "#contracts/teams/imports.ts"
import imports from "#i18n/generated/teams/imports.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { importErrorMessage } from "../imports-helper.ts"

const t = scope(imports, "teams.imports.status")

/** Le bilan de chaque fichier, dans l'ordre d'envoi : ses compteurs, ou « Refusé » et son motif. */
export const Files = ({ files }: { files: readonly ImportFileModel[] }) => (
  <section id="import_files" aria-labelledby="import_files_title">
    <h3 id="import_files_title" className="mb-2 text-sm font-medium">
      {t(".files_title", { count: files.length })}
    </h3>
    <ul className="divide-y divide-line rounded-ln border border-line">
      {files.map((file) => (
        <li key={file.name} className="flex flex-col gap-1 px-4 py-2">
          <span className="min-w-0 truncate font-medium text-ink" title={file.name}>
            {file.name}
          </span>
          {file.status === "rejected" ? (
            <span className="flex flex-wrap items-baseline gap-2">
              <Badge tone="error">{t(".file_rejected")}</Badge>
              <span className="text-sm text-error">{file.reason && importErrorMessage(file.reason)}</span>
            </span>
          ) : (
            <span className="text-sm text-mute tabular-nums">
              {[
                t(".file_counts.imported", { count: file.imported ?? 0 }),
                t(".file_counts.skipped", { count: file.skipped ?? 0 }),
                t(".file_counts.errors", { count: file.errors ?? 0 }),
              ].join(" · ")}
            </span>
          )}
        </li>
      ))}
    </ul>
  </section>
)
