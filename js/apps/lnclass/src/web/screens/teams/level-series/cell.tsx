import type { SeriesCellModel } from "#contracts/teams/series.ts"
import series from "#i18n/generated/teams/series.ts"
import { scope } from "#i18n/index.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Icon } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"
import { useRefusal } from "../taxonomy-parts.tsx"

const t = scope(series, "teams.level_series.cell")
const TOGGLE =
  "relative inline-grid size-8 cursor-pointer place-items-center rounded-sm border-2 transition after:absolute after:-inset-2 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"

/** Une case de la matrice niveau × série : cochée, elle retire le couple ; décochée, elle le crée. */
export function Cell({ cell }: { cell: SeriesCellModel }) {
  const { levelSlug, seriesSlug, linked, used } = cell
  const name = t(".label", { level: cell.levelName, series: cell.seriesName })
  const label = used ? `${name}, ${t(".used")}` : name
  const path = `/teams/levels/${levelSlug}/series`
  const tone = linked ? "border-brand bg-brand text-on-brand hover:bg-brand/85" : "border-line bg-white text-transparent hover:border-brand"
  return (
    <td id={`level_series_${levelSlug}_${seriesSlug}`} className="px-2 py-2 text-center">
      <ButtonTo
        {...(linked ? { action: `${path}/${seriesSlug}`, method: "delete" as const } : { action: path, body: { series_slug: seriesSlug } })}
        onFailure={useRefusal()}
        form={{ className: "inline-flex" }}
        className={cx(TOGGLE, tone)}
        aria-pressed={linked}
        aria-label={label}
        title={label}
      >
        <Icon name={linked && used ? "lock-closed" : "check"} variant="mini" size="sm" />
      </ButtonTo>
    </td>
  )
}
