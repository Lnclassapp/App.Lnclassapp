import type { MaterialsModel } from "#contracts/teams/materials.ts"
import texts from "#i18n/generated/teams/materials.ts"
import { scope } from "#i18n/index.ts"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { NewLink, REFERENTIAL_PATH, TableFrame, TableHead } from "../taxonomy-parts.tsx"
import { MaterialRow } from "./material-row.tsx"

const t = scope(texts, "teams.materials.index")
const COLUMNS = ["material", "shortname", "category", "courses", "teachers"] as const

/** Les matières du référentiel, par nom. */
export const Materials = ({ materials }: MaterialsModel) => (
  <Shell title={t(".page_title")} navKey="referential">
    <PageHeader title={t(".title")} subtitle={t(".subtitle")} back={{ label: t(".back"), href: REFERENTIAL_PATH }}>
      <NewLink href="/teams/materials/new">{t(".new")}</NewLink>
    </PageHeader>
    <TableFrame>
      <table className="w-full min-w-2xl text-left text-sm">
        <caption className="sr-only">{t(".caption")}</caption>
        <TableHead columns={COLUMNS.map((column) => t(`.columns.${column}`))}>
          <th scope="col" className="sticky-actions px-4 py-3">
            <span className="sr-only">{t(".columns.actions")}</span>
          </th>
        </TableHead>
        <tbody id="materials" className="divide-y divide-line">
          {materials.map((material) => (
            <MaterialRow key={material.slug} material={material} />
          ))}
        </tbody>
      </table>
      <div id="materials_empty">
        {materials.length === 0 && <EmptyState title={t(".empty_title")} description={t(".empty_description")} icon="book-open" />}
      </div>
    </TableFrame>
  </Shell>
)
