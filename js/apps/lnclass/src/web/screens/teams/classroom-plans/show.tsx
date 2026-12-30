import type { ClassroomPlanModel } from "#contracts/teams/classroom-plans.ts"
import plans from "#i18n/generated/teams/classroom_plans.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { REFERENTIAL_PATH, TableFrame, TableHead } from "../taxonomy-parts.tsx"
import { LineRow } from "./line-row.tsx"
import { Totals } from "./totals.tsx"
import { UndefinedLines } from "./undefined.tsx"

const t = scope(plans, "teams.classroom_plans.show")
const COLUMNS = ["level", "series", "public", "private"] as const

/** Le plan des classes générées : une ligne par niveau du premier cycle et par couple niveau × série du second. */
export const ClassroomPlanScreen = ({ lines, totals, undefinedCount }: ClassroomPlanModel) => (
  <Shell title={t(".page_title")} navKey="referential">
    <PageHeader title={t(".title")} subtitle={t(".subtitle")} back={{ label: t(".back"), href: REFERENTIAL_PATH }} />
    <p id="classroom-plan-notice" className="mb-4 flex items-start gap-2 text-sm text-mute">
      <Icon name="information-circle" variant="mini" size="sm" className="mt-0.5 shrink-0 text-info" />
      <span>{t(".notice")}</span>
    </p>
    <UndefinedLines count={undefinedCount} />
    <Totals totals={totals} />
    {lines.length === 0 ? (
      <div id="classroom_plan_empty">
        <EmptyState
          title={t(".empty_title")}
          description={t(".empty_description")}
          icon="calculator"
          action={{ label: t(".empty_action"), href: "/teams/levels", icon: "squares-2x2" }}
        />
      </div>
    ) : (
      <TableFrame>
        <table className="w-full text-left text-sm">
          <TableHead columns={COLUMNS.map((column) => t(`.columns.${column}`))}>
            <th scope="col" className="px-4 py-3">
              <span className="sr-only">{t(".columns.actions")}</span>
            </th>
          </TableHead>
          <tbody id="classroom_plan_lines" className="divide-y divide-line">
            {lines.map((line) => (
              <LineRow key={line.key} line={line} />
            ))}
          </tbody>
        </table>
      </TableFrame>
    )}
  </Shell>
)
