import type { ClassroomPlanModel } from "#contracts/teams/classroom-plans.ts"
import plans from "#i18n/generated/teams/classroom_plans.ts"
import { scope } from "#i18n/index.ts"

const t = scope(plans, "teams.classroom_plans.totals")
const TOTALS = [
  ["public", "first"],
  ["public", "both"],
  ["private", "first"],
  ["private", "both"],
] as const

/** Les classes d'un établissement selon le plan : collège et lycée, public et privé. */
export const Totals = ({ totals }: Pick<ClassroomPlanModel, "totals">) => (
  <ul id="classroom_plan_totals" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t(".label")}>
    {TOTALS.map(([schoolType, cycle]) => {
      const count = totals[schoolType][cycle]
      return (
        <li key={`${schoolType}_${cycle}`} id={`classroom_plan_total_${schoolType}_${cycle}`} className="rounded-ln bg-mist px-3 py-4">
          <span className="block text-sm font-medium text-ink">{t(`.${schoolType}_${cycle}`)}</span>{" "}
          <span className="font-display text-3xl font-medium tabular-nums text-ink">{count}</span>{" "}
          <span className="text-sm text-mute">{t(".classrooms", { count })}</span>
        </li>
      )
    })}
  </ul>
)
