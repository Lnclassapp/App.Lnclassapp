import type { ActivityPeriod } from "@lnclass/domain/analytics/entities/activity-period"
import type { ActivityActivesModel, ActivityModel } from "#contracts/teams/cockpit/activities.ts"
import activity from "#i18n/generated/teams/cockpit/activity.ts"
import { scope } from "#i18n/index.ts"
import { cockpitNumber, DASH, dayLabel } from "../../cockpit-helper.ts"
import { FrameError } from "../../dashboards/frame-error.tsx"
import { activityAverage, activityPeriodLabel, activityRatio } from "../activity-helper.ts"
import { Curve } from "./curve.tsx"

const t = scope(activity, "teams.cockpit.activities.period")

type PeriodProps = Pick<ActivityModel, "actives" | "allDays" | "query"> & { period: ActivityPeriod }

export const Period = ({ period, actives, allDays, query }: PeriodProps) => (
  <section className="mb-6" aria-labelledby="activity-period">
    <h2 id="activity-period" className="mb-1 text-base font-medium text-ink">
      {t(".title", { period: activityPeriodLabel(period) })}
    </h2>
    {period.clampedFrom && <p className="mb-2 text-xs text-mute">{t(".since", { date: dayLabel(period.clampedFrom) })}</p>}
    {actives === null ? (
      <FrameError />
    ) : actives.dauAverage === null ? (
      <div className="rounded-card border border-line bg-white p-5 text-center">
        <p className="font-display text-4xl text-mute" aria-hidden="true">
          —
        </p>
        <p className="mt-2 text-sm text-mute">{t(".empty")}</p>
      </div>
    ) : (
      <>
        <Tiles {...actives} />
        {/* Un jour seul se lit dans les tuiles. */}
        {period.days.length > 1 && <Curve days={period.days} actives={actives} allDays={allDays} query={query} />}
      </>
    )}
  </section>
)

function Tiles({ dauAverage, wau, mau, ratio, lastDay }: ActivityActivesModel) {
  const date = lastDay ? dayLabel(lastDay) : DASH
  const tiles = [
    { key: "dau", label: t(".tiles.dau"), value: activityAverage(dauAverage) },
    { key: "wau", label: t(".tiles.wau", { date }), value: cockpitNumber(wau) },
    { key: "mau", label: t(".tiles.mau", { date }), value: cockpitNumber(mau) },
    { key: "ratio", label: t(".tiles.ratio"), value: activityRatio(ratio) },
  ] as const
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {tiles.map(({ key, label, value }) => (
        <li key={key} className="rounded-card border border-line bg-white p-4">
          <p className="text-xs text-mute">{label}</p>
          <p className="mt-1 font-display text-3xl tabular-nums text-ink">{value}</p>
          <p className="mt-2 text-xs text-mute">{t(`.definitions.${key}`)}</p>
        </li>
      ))}
    </ul>
  )
}
