import type { DashboardModel } from "#contracts/teams/dashboards.ts"
import cockpit from "#i18n/generated/teams/cockpit/cockpit.ts"
import { scope } from "#i18n/index.ts"
import { cockpitNumber, NBSP, oneDecimal, signOf } from "../../cockpit-helper.ts"
import { Bars } from "../bars.tsx"
import { Delta } from "../delta.tsx"

const t = scope(cockpit, "teams.cockpit.cockpit.north_star")

type Summary = Extract<DashboardModel, { failed: false }>["summary"]
type NorthStarProps = Pick<DashboardModel, "week" | "weeks"> & { summary: Summary }

/** « — » et une phrase sans exercice terminé : jamais 0, jamais de croissance. */
export function NorthStar({ summary, week, weeks }: NorthStarProps) {
  const { learners, previousLearners, goal, growth, series } = summary
  return (
    <section data-north-star="" aria-labelledby="north_star_title" className="rounded-card border border-line bg-white p-5">
      <h2 id="north_star_title" className="text-sm text-mute">
        {t(".title")}
      </h2>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span data-value="" className="font-display text-4xl tabular-nums text-ink">
          {cockpitNumber(learners)}
        </span>
        {learners !== null && <Delta current={learners} previous={previousLearners} />}
        <span className="text-sm text-mute">{learners === null ? t(".empty") : goalText(goal)}</span>
      </div>
      <div className="mt-4">
        <Bars series={series} weeks={weeks} selected={week} />
      </div>
      <p className="mt-3 text-sm text-mute">{growthText(growth)}</p>
    </section>
  )
}

function goalText(goal: Summary["goal"]): string {
  if (goal === null) return t(".goal_pending")
  const target = cockpitNumber(goal.target)
  return goal.missing === 0 ? t(".goal_reached", { target }) : t(".goal", { target, missing: cockpitNumber(goal.missing) })
}

function growthText(growth: number | null): string {
  if (growth === null) return t(".growth_none")
  return t(".growth", { value: t(".growth_value", { sign: signOf(growth), value: oneDecimal(Math.abs(growth)), nbsp: NBSP }) })
}
