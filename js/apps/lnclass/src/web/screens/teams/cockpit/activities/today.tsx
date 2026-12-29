import type { ActivityTileModel, ActivityTodayModel } from "#contracts/teams/cockpit/activities.ts"
import activity from "#i18n/generated/teams/cockpit/activity.ts"
import { scope } from "#i18n/index.ts"
import { cockpitNumber } from "../../cockpit-helper.ts"
import { FrameError } from "../../dashboards/frame-error.tsx"
import { activityDelta, activityHourLabel } from "../activity-helper.ts"

const t = scope(activity, "teams.cockpit.activities.today")
const LABELS = {
  students: t(".tiles.students"),
  teachers: t(".tiles.teachers"),
  schoolAdmins: t(".tiles.school_admins"),
  signups: t(".tiles.signups"),
  exercises: t(".tiles.exercises"),
} as const satisfies Record<ActivityTileModel["key"], string>

export const Today = ({ today }: { today: ActivityTodayModel | null }) => (
  <section className="mb-6" aria-labelledby="activity-today">
    <h2 id="activity-today" className="mb-3 text-base font-medium text-ink">
      {t(".title")}
    </h2>
    {today === null ? (
      <FrameError />
    ) : (
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {today.tiles.map((tile) => (
          <Tile key={tile.key} tile={tile} hour={activityHourLabel(today.hour)} />
        ))}
      </ul>
    )}
  </section>
)

const Tile = ({ tile: { key, value, yesterday, lastWeek }, hour }: { tile: ActivityTileModel; hour: string }) => (
  <li className="rounded-card border border-line bg-white p-4">
    <p className="text-xs text-mute">{LABELS[key]}</p>
    <p className="mt-1 font-display text-3xl tabular-nums text-ink">{cockpitNumber(value)}</p>
    <p className="mt-2 text-xs tabular-nums text-mute">
      {t(".yesterday", { hour, value: cockpitNumber(yesterday) })}
      {change(value, yesterday)}
    </p>
    <p className="text-xs tabular-nums text-mute">
      {t(".last_week", { hour, value: cockpitNumber(lastWeek) })}
      {change(value, lastWeek)}
    </p>
  </li>
)

/** Rien à comparer avec un jour sans mesure ou à zéro. */
const change = (value: number, before: number | null): string => (before ? ` · ${activityDelta(value, before)}` : "")
