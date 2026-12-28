import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import type { ImportReportModel } from "#contracts/teams/imports.ts"
import imports from "#i18n/generated/teams/imports.ts"
import { scope } from "#i18n/index.ts"
import { importErrorMessage } from "../imports-helper.ts"

const t = scope(imports, "teams.imports.import_errors")

/** Une ligne par erreur : fichier, chemin JSON, motif ; au-delà de 1 000, le reste est annoncé. */
export const ImportErrors = ({ report: { importErrors: errors, errorCount } }: { report: ImportReportModel }) => (
  <div>
    <h3 className="mb-2 text-sm font-medium">{t(".title")}</h3>
    <ul id="import_errors" className="divide-y divide-line rounded-ln border border-line">
      {errors.map((error, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: deux erreurs peuvent être identiques, et la liste ne change plus
        <li key={index} className="flex flex-col gap-1 px-4 py-2 sm:flex-row sm:items-baseline sm:gap-4">
          <span className="flex shrink-0 flex-col">
            {error.file && <span className="text-xs font-medium text-ink">{error.file}</span>}
            <code className="font-mono text-xs text-ink">{error.path}</code>
          </span>
          <span className="text-sm text-mute">{importErrorMessage(error)}</span>
        </li>
      ))}
    </ul>
    {errors.length >= ImportKind.MAX_ERRORS && (
      <p className="mt-2 text-sm text-mute">{t(".more", { count: Math.max(errorCount - errors.length, 0) })}</p>
    )}
  </div>
)
