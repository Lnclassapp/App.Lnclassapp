import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import type { ShowImportModel } from "#contracts/teams/imports.ts"
import generations from "#i18n/generated/teams/classroom_generations.ts"
import imports from "#i18n/generated/teams/imports.ts"
import { l, scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { codeRegenerationSelectionLabel } from "../code-regenerations-helper.ts"
import { importFilesLabel, importKindName } from "../imports-helper.ts"
import { ImportStatus } from "./status.tsx"

const t = scope(imports, "teams.imports.show")
const withoutFile = scope(generations, "teams.imports.show")

/** Le rapport d'un import : type, fichier, auteur et date, puis son suivi. Sans fichier (génération), le titre est le nom du type. */
export function ShowImport({ import: report, regeneration }: ShowImportModel) {
  const kind = importKindName(report.kind)
  const isImport = ImportKind.isValid(report.kind)
  const author = { author: report.importedByName, date: l(report.createdAt, "short") }
  const subtitle = isImport
    ? t(".subtitle", { filename: importFilesLabel(report), ...author })
    : withoutFile(".subtitle_without_file", author)
  return (
    <Shell title={isImport ? t.dynamic(`.page_titles.${report.kind}`) : kind} navKey="imports">
      <PageHeader
        title={isImport ? t(".title", { kind }) : kind}
        back={{ label: t(".back"), href: "/teams/imports" }}
        subtitle={
          <>
            {subtitle}
            {/* UDR-0105 : une régénération de masse dit sa sélection, jamais un code. */}
            {regeneration && (
              <span id="code_regeneration_selection" className="mt-1 block text-sm">
                {codeRegenerationSelectionLabel({ kind: report.kind, ...regeneration })}
              </span>
            )}
          </>
        }
      />
      <Card>
        <ImportStatus key={report.publicId} report={report} />
      </Card>
    </Shell>
  )
}
