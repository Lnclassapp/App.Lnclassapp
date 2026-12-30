import { ActivityPeriod } from "@lnclass/domain/analytics/entities/activity-period"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { ActivityModel } from "#contracts/teams/cockpit/activities.ts"
import activity from "#i18n/generated/teams/cockpit/activity.ts"
import { scope, strftime } from "#i18n/index.ts"
import { Shell } from "#web/layouts/shell.tsx"
import { dayLabel } from "../../cockpit-helper.ts"
import { FrameError } from "../../dashboards/frame-error.tsx"
import { CockpitTabs } from "../tabs.tsx"
import { Filters } from "./filters.tsx"
import { Period } from "./period.tsx"
import { Retention } from "./retention.tsx"
import { Today } from "./today.tsx"

const t = scope(activity, "teams.cockpit.activities.show")

/** Trois blocs indépendants : un échec n'éteint que le sien. */
export function ShowActivity({ askedWeek, now, query, role, allDays, period, cohort, frame, ...blocks }: ActivityModel) {
  const today = toCalendarDate(new Date(now))
  const shown = new ActivityPeriod({ ...period, today })
  return (
    <Shell title={t(".page_title")} navKey="dashboard">
      <header className="mb-5">
        <h1 className="font-display text-2xl font-medium text-ink">{t(".title")}</h1>
        {frame && <p className="mt-1 text-sm text-mute">{subtitle(now, frame.rolledThrough)}</p>}
      </header>
      <CockpitTabs current="activity" week={askedWeek} />
      {frame ? (
        <Filters query={query} role={role} period={period} frame={frame} today={today} />
      ) : (
        <div className="mb-6">
          <FrameError />
        </div>
      )}
      <Today today={blocks.today} />
      <Period period={shown} actives={blocks.actives} allDays={allDays} query={query} />
      <Retention retention={blocks.retention} cohort={cohort} query={query} allDays={allDays} today={today} />
      <p className="mt-6 text-sm text-mute">{t(".decision")}</p>
    </Shell>
  )
}

function subtitle(now: string, rolledThrough: string | null): string {
  const at = new Date(now)
  const moment = { day: dayLabel(toCalendarDate(at)), time: strftime(at, "%H:%M") }
  return rolledThrough ? t(".subtitle", { ...moment, rolled: dayLabel(rolledThrough) }) : t(".subtitle_no_rollup", moment)
}
