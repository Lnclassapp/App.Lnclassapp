import type { SeriesMatrixModel } from "#contracts/teams/series.ts"
import texts from "#i18n/generated/teams/series.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Cell } from "../level-series/cell.tsx"
import { TableFrame } from "../taxonomy-parts.tsx"

const t = scope(texts, "teams.series.matrix")

/** Les niveaux du second cycle × les séries : une case cochée ouvre la série au niveau. */
export const Matrix = ({ levels, series }: SeriesMatrixModel) => (
  <section id="level_series_matrix" aria-labelledby="level_series_matrix_title">
    <div className="mb-4">
      <h2 id="level_series_matrix_title" className="font-display text-xl font-medium">
        {t(".title")}
      </h2>
      <p className="mt-1 text-sm text-mute">{t(".subtitle")}</p>
    </div>
    {levels.length === 0 || series.length === 0 ? (
      <Card>
        <p className="text-sm text-mute">{t(".empty")}</p>
      </Card>
    ) : (
      <>
        <TableFrame>
          <table className="w-full text-sm">
            <thead className="border-b border-line text-xs text-mute">
              <tr>
                <th scope="col" className="px-4 py-3 text-left font-medium">
                  {t(".level")}
                </th>
                {series.map(({ slug, name }) => (
                  <th key={slug} scope="col" className="px-2 py-3 text-center font-medium text-ink">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {levels.map(({ slug, name, cells }) => (
                <tr key={slug}>
                  <th scope="row" className="px-4 py-2 text-left font-medium whitespace-nowrap">
                    {name}
                  </th>
                  {cells.map((cell) => (
                    <Cell key={cell.seriesSlug} cell={cell} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </TableFrame>
        <p className="mt-3 flex items-center gap-2 text-xs text-mute">
          <Icon name="lock-closed" variant="mini" size="sm" />
          {t(".used_legend")}
        </p>
      </>
    )}
  </section>
)
