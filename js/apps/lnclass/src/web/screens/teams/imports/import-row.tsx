import type { ImportRowModel } from "#contracts/teams/imports.ts"
import { l } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge } from "#web/components/badge.tsx"
import { importStatusLabel } from "../../catalog/import-status-helper.ts"
import { importFilesLabel, importKindName, importStatusTone } from "../imports-helper.ts"

/** Une ligne du tableau des imports ; sans fichier (génération des classes), le lien dit « Voir le rapport ». */
export const ImportRow = ({ row }: { row: ImportRowModel }) => (
  <tr id={`import_${row.publicId}`} className="align-middle">
    <td className="px-4 py-3 whitespace-nowrap text-mute">{l(row.createdAt, "short")}</td>
    <td className="px-4 py-3 whitespace-nowrap">{importKindName(row.kind)}</td>
    <td className="max-w-56 truncate px-4 py-3">
      <A href={`/teams/imports/${row.publicId}`} top className="font-medium text-ink underline-offset-4 hover:underline">
        {importFilesLabel(row)}
      </A>
    </td>
    <td className="px-4 py-3">
      <Badge tone={importStatusTone(row.status)} dot>
        {importStatusLabel(row)}
      </Badge>
    </td>
    <td className="px-4 py-3 tabular-nums">{row.importedCount}</td>
    <td className="px-4 py-3 tabular-nums">{row.skippedCount}</td>
    <td className="px-4 py-3 tabular-nums">{row.errorCount}</td>
    <td className="px-4 py-3 whitespace-nowrap">{row.importedByName}</td>
  </tr>
)
