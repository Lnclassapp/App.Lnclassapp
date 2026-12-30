import type { SeriesModel } from "#contracts/teams/series.ts"
import texts from "#i18n/generated/teams/series.ts"
import { scope } from "#i18n/index.ts"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { NewLink, REFERENTIAL_PATH, TableFrame, TableHead } from "../taxonomy-parts.tsx"
import { Matrix } from "./matrix.tsx"
import { SeriesRow } from "./series-row.tsx"

const t = scope(texts, "teams.series.index")
const COLUMNS = ["name", "slug", "levels", "classrooms", "courses"] as const

/** Les séries du référentiel, puis la matrice niveau × série. */
export const SeriesScreen = ({ series, matrix }: SeriesModel) => (
  <Shell title={t(".page_title")} navKey="referential">
    <PageHeader title={t(".title")} subtitle={t(".subtitle")} back={{ label: t(".back"), href: REFERENTIAL_PATH }}>
      <NewLink href="/teams/series/new">{t(".new")}</NewLink>
    </PageHeader>
    <TableFrame className="mb-8">
      <table className="w-full min-w-2xl text-left text-sm">
        <TableHead columns={COLUMNS.map((column) => t(`.columns.${column}`))}>
          <th scope="col" className="sticky-actions px-4 py-3 text-right font-medium">
            {t(".columns.actions")}
          </th>
        </TableHead>
        <tbody id="series" className="divide-y divide-line">
          {series.map((row) => (
            <SeriesRow key={row.slug} row={row} />
          ))}
        </tbody>
      </table>
      {series.length === 0 && (
        <div id="series_empty" className="p-6">
          <EmptyState title={t(".empty_title")} description={t(".empty_description")} icon="squares-2x2" />
        </div>
      )}
    </TableFrame>
    <Matrix {...matrix} />
  </Shell>
)
