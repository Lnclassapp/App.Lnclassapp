import { ClassroomPlan } from "@lnclass/domain/classroom/entities/classroom-plan"
import type { ClassroomPlanLineModel } from "#contracts/teams/classroom-plans.ts"
import plans from "#i18n/generated/teams/classroom_plans.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { cx } from "#web/lib/cx.ts"
import { TEXT_LINK } from "../taxonomy-parts.tsx"

const t = scope(plans, "teams.classroom_plans.line_row")

/** L'adresse d'une ligne : son niveau, puis sa série si elle en a une. */
export const linePath = ({ levelSlug, seriesSlug }: Pick<ClassroomPlanLineModel, "levelSlug" | "seriesSlug">): string =>
  `/teams/classroom-plan/${levelSlug}${seriesSlug === null ? "" : `/${seriesSlug}`}`

export const LineRow = ({ line }: { line: ClassroomPlanLineModel }) => (
  <tr id={`classroom_plan_line_${line.key}`} className="align-middle">
    <th scope="row" className="px-4 py-3 font-medium whitespace-nowrap text-ink">
      {line.levelName}
    </th>
    {line.unlinked ? (
      <>
        <td colSpan={3} className="px-4 py-3 text-mute">
          {t(".no_series")}{" "}
          <A href="/teams/series" className={cx("ml-1", TEXT_LINK)}>
            {t(".link_series")}
          </A>
        </td>
        <td className="px-4 py-3" />
      </>
    ) : (
      <>
        <td className="px-4 py-3">{line.seriesName === null ? t(".no_series_placeholder") : <Badge size="sm">{line.seriesName}</Badge>}</td>
        {ClassroomPlan.SCHOOL_TYPES.map((schoolType) => (
          <td key={schoolType} className="px-4 py-3 tabular-nums">
            <Count count={line.counts[schoolType]} />
          </td>
        ))}
        <td className="px-4 py-3">
          <div className="flex justify-end">
            <Dropdown label={t(".actions", { name: line.name })} id={`classroom-plan-actions-${line.key}`} fixed>
              <DropdownItem href={`${linePath(line)}/edit`} icon="pencil-square" modal>
                {t(".edit")}
              </DropdownItem>
            </Dropdown>
          </div>
        </td>
      </>
    )}
  </tr>
)

function Count({ count }: { count: number | null }) {
  if (count === null)
    return (
      <span data-plan="undefined">
        <Badge tone="warning" size="sm" icon="exclamation-triangle">
          {t(".undefined")}
        </Badge>
      </span>
    )
  if (count === 0)
    return (
      <>
        <span className="text-mute">0</span>
        <span className="sr-only">{t(".none")}</span>
      </>
    )
  return <span className="font-medium text-ink">{count}</span>
}
