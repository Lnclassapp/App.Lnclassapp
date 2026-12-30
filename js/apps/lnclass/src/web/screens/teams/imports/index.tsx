import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import { useEffect, useState } from "react"
import type { ImportRowModel, ImportsModel } from "#contracts/teams/imports.ts"
import imports from "#i18n/generated/teams/imports.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { Icon } from "#web/components/icon.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { importKindName, onImportStarted } from "../imports-helper.ts"
import { ImportRow } from "./import-row.tsx"

const t = scope(imports, "teams.imports.index")
const COLUMNS = ["date", "kind", "file", "status", "imported", "skipped", "errors", "author"] as const

/** L'écran des imports : rapports récents, filtrables par type ; « Nouvel import » ouvre l'envoi en fenêtre. */
export function Imports({ kind: current, imports: listed }: ImportsModel) {
  const rows = [...useStartedRows(listed), ...listed]
  return (
    <Shell title={t(".page_title")}>
      <PageHeader title={t(".title")} subtitle={t(".subtitle")}>
        <Dropdown
          label={t(".new")}
          id="new-import-menu"
          trigger={
            <span className="flex items-center gap-2 pl-3 text-sm font-medium">
              <Icon name="arrow-up-tray" size="sm" />
              {t(".new")}
            </span>
          }
        >
          {ImportKind.KINDS.map((kind) => (
            <DropdownItem key={kind} href={`/teams/imports/new?kind=${kind}`} modal>
              {importKindName(kind)}
            </DropdownItem>
          ))}
        </Dropdown>
      </PageHeader>

      <nav aria-label={t(".filter_label")} className="mb-5 flex flex-wrap gap-2">
        {[null, ...ImportKind.REPORT_KINDS].map((kind) => (
          <A
            key={kind ?? "all"}
            href={kind === null ? "/teams/imports" : `/teams/imports?kind=${kind}`}
            aria-current={kind === current ? "page" : undefined}
            className={cx(
              "inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-medium transition",
              kind === current ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:bg-mist",
            )}
          >
            {kind === null ? t(".all") : importKindName(kind)}
          </A>
        ))}
      </nav>

      <div className="overflow-x-auto rounded-card border border-line bg-white shadow-card">
        <table className="w-full min-w-3xl text-left text-sm">
          <thead className="border-b border-line text-xs text-mute">
            <tr>
              {COLUMNS.map((column) => (
                <th key={column} scope="col" className="px-4 py-3 font-medium">
                  {t(`.columns.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody id="imports" className="divide-y divide-line">
            {rows.map((row) => (
              <ImportRow key={row.publicId} row={row} />
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div id="imports_empty" className="p-6">
            <EmptyState title={t(".empty_title")} description={t(".empty_description")} icon="arrow-up-tray" />
          </div>
        )}
      </div>
    </Shell>
  )
}

/** Les imports partis depuis que la liste est affichée, le dernier en tête, quel que soit le filtre ; une liste relue les contient déjà. */
function useStartedRows(listed: readonly ImportRowModel[]): readonly ImportRowModel[] {
  const [started, setStarted] = useState<{ list: readonly ImportRowModel[]; rows: readonly ImportRowModel[] }>({ list: listed, rows: [] })
  useEffect(
    () => onImportStarted((row) => setStarted(({ list, rows }) => ({ list: listed, rows: [row, ...(list === listed ? rows : [])] }))),
    [listed],
  )
  return started.list === listed ? started.rows : []
}
