import { ActivityRules } from "@lnclass/domain/analytics/entities/activity-rules"
import { BuildActivity } from "@lnclass/domain/analytics/use-cases/build-activity"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { ActivityModel, ActivityRetentionModel, DayRange } from "#contracts/teams/cockpit/activities.ts"
import activity from "#i18n/generated/teams/cockpit/activity.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { cx } from "#web/lib/cx.ts"
import { useVisit } from "#web/lib/navigation-hooks.ts"
import { cockpitNumber, dayLabel, withQuery } from "../../cockpit-helper.ts"
import { FrameError } from "../../dashboards/frame-error.tsx"
import { activityRetentionLabel, activityRetentionPoints, activityRetentionRate } from "../activity-helper.ts"
import { curveX, RETENTION_GRIDLINES } from "../retentions-helper.ts"
import { COCKPIT_PATHS } from "../tabs.tsx"
import { DateField } from "./date-field.tsx"

const t = scope(activity, "teams.cockpit.activities.retention")
const STEPS = ActivityRules.RETENTION_STEPS

type RetentionProps = Pick<ActivityModel, "retention" | "cohort" | "query" | "allDays"> & { today: CalendarDate }

export const Retention = ({ retention, cohort, query, allDays, today }: RetentionProps) => (
  <section className="mb-6" aria-labelledby="activity-retention">
    <h2 id="activity-retention" className="mb-2 text-base font-medium text-ink">
      {t(".title")}
    </h2>
    {retention === null ? (
      <FrameError />
    ) : (
      <>
        {/* biome-ignore lint/a11y/useSemanticElements: les liens de Rails, dans un groupe nommé */}
        <div role="group" aria-label={t(".population.label")} className="mb-3 flex gap-2">
          {BuildActivity.POPULATIONS.map((population) => (
            <A
              key={population}
              href={withQuery(COCKPIT_PATHS.activity, { ...query, population, ...(allDays && { all_days: "1" }) })}
              aria-current={population === retention.population ? "true" : undefined}
              className={cx(
                "inline-flex min-h-tap items-center rounded-ln px-5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand",
                population === retention.population ? "bg-ink text-white" : "bg-mist text-ink hover:bg-line",
              )}
            >
              {t(`.population.${population}`)}
            </A>
          ))}
        </div>
        <CohortForm query={query} population={retention.population} cohort={cohort} today={today} />
        {retention.size === 0 ? <p className="text-sm text-mute">{t(".empty")}</p> : <Rates retention={retention} cohort={cohort} />}
        <p className="mt-2 text-xs text-mute">{t(`.definition.${retention.population}`)}</p>
      </>
    )}
  </section>
)

type CohortFormProps = Pick<ActivityModel, "query" | "cohort"> & Pick<ActivityRetentionModel, "population"> & { today: CalendarDate }

function CohortForm({ query, population, cohort, today }: CohortFormProps) {
  const visit = useVisit()
  const { population: _, cohort_from: __, cohort_to: ___, ...kept } = query
  const hidden = { ...kept, population }
  return (
    <form
      action={COCKPIT_PATHS.activity}
      method="get"
      className="mb-3"
      onSubmit={(event) => {
        event.preventDefault()
        const fields = [...new FormData(event.currentTarget)].map(([name, value]) => [name, String(value)])
        void visit(`${COCKPIT_PATHS.activity}?${new URLSearchParams(fields)}`)
      }}
    >
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <DateField id="activity_cohort_from" name="cohort_from" label={t(".cohort_from")} query={query} value={cohort.from} max={today} />
        <DateField id="activity_cohort_to" name="cohort_to" label={t(".cohort_to")} query={query} value={cohort.to} max={today} />
        <button
          type="submit"
          className="min-h-tap w-full shrink-0 rounded-ln bg-ink px-5 text-sm font-medium text-white focus-visible:outline-2 focus-visible:outline-brand sm:w-auto"
        >
          {t(".apply")}
        </button>
      </div>
    </form>
  )
}

/** « — » pour un jour que la cohorte n'a pas atteint : jamais 0 %. */
function Rates({ retention, cohort }: { retention: ActivityRetentionModel; cohort: DayRange }) {
  const { size, rates } = retention
  return (
    <>
      <p className="mb-3 text-sm text-mute">
        {t(".size", { count: size, size: cockpitNumber(size), from: dayLabel(cohort.from), to: dayLabel(cohort.to) })}
      </p>
      <ul className="grid grid-cols-5 gap-2 text-center">
        {STEPS.map((step) => {
          const rate = rates[step - 1] ?? null
          return (
            <li key={step} className="rounded-card border border-line bg-white p-3">
              <p className="text-xs text-mute">{t(".step", { step })}</p>
              <p className={cx("mt-1 font-display text-xl tabular-nums sm:text-2xl", rate === null ? "text-mute" : "text-ink")}>
                {activityRetentionRate(rate)}
              </p>
            </li>
          )
        })}
      </ul>
      <div className="mt-3 rounded-card border border-line bg-white p-4">
        <svg
          viewBox="0 0 640 220"
          role="img"
          preserveAspectRatio="none"
          className="h-auto w-full"
          aria-label={activityRetentionLabel(retention, cohort)}
        >
          <g className="stroke-line">
            {RETENTION_GRIDLINES.map(({ value, y }) => (
              <line key={value} x1="40" y1={y} x2="630" y2={y} />
            ))}
          </g>
          {RETENTION_GRIDLINES.map(({ value, y }) => (
            <text key={value} x="36" y={y + 4} textAnchor="end" className="fill-mute text-2xs">
              {`${value} %`}
            </text>
          ))}
          <polyline fill="none" strokeWidth="3" className="stroke-brand" points={activityRetentionPoints(rates)} />
          {[0, ...STEPS].map((step) => (
            <text key={step} x={curveX(step, rates.length + 1)} y="216" textAnchor="middle" className="fill-mute text-2xs">
              {t(".step", { step })}
            </text>
          ))}
        </svg>
      </div>
    </>
  )
}
