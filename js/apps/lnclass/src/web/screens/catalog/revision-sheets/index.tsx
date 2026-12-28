import type { RevisionSheetsModel } from "#contracts/catalog/revision-sheets.ts"
import revisionSheets from "#i18n/generated/catalog/revision_sheets.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Pagination } from "#web/components/pagination.tsx"
import { InnerHeader } from "#web/components/screens.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"

const t = scope(revisionSheets, "catalog.revision_sheets.index")

/** `GET /student/fiches` : les leçons du niveau de l'élève qui ont une fiche de révision. */
export function RevisionSheetsIndex({ sheets, page, pages }: RevisionSheetsModel) {
  // La fiche ramène à cette page de la liste.
  const from = page > 1 ? `from=revision_sheets&page=${page}` : "from=revision_sheets"
  return (
    <Shell title={t(".title")} inner>
      <div className="mx-auto w-full max-w-180 space-y-6 pb-6">
        <InnerHeader title={t(".title")} backHref="/students" />
        {sheets.length === 0 ? (
          <div id="revision_sheets_empty">
            <EmptyState title={t(".empty")} icon="book-open" />
          </div>
        ) : (
          <>
            <ul id="revision_sheets" className="grid gap-3 md:grid-cols-2">
              {sheets.map(({ slug, name, levelName, seriesName, materialName }) => (
                <li key={slug}>
                  <A
                    href={`/courses/${slug}/fiche?${from}`}
                    preload={false}
                    className="flex h-full min-h-tap items-center gap-3 rounded-ln border border-line bg-white p-4 text-ink hover:border-brand focus-visible:outline-2 focus-visible:outline-brand"
                  >
                    <span
                      className="grid size-10 shrink-0 place-items-center rounded-ln bg-tint-indigo text-brand-strong"
                      aria-hidden="true"
                    >
                      <Icon name="book-open" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-medium">{name}</span>
                      <span className="block text-sm text-mute">
                        {t(".metadata", { level: [levelName, seriesName].filter(Boolean).join(" "), material: materialName })}
                      </span>
                    </span>
                  </A>
                </li>
              ))}
            </ul>
            <Pagination page={page} pages={pages} />
          </>
        )}
      </div>
    </Shell>
  )
}
