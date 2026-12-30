import type { CockpitFrameModel } from "#contracts/teams/cockpit/base.ts"
import cockpit from "#i18n/generated/teams/cockpit/shared.ts"
import { scope } from "#i18n/index.ts"
import { cockpitStamp, cockpitWeekLabel } from "../cockpit-helper.ts"

const t = scope(cockpit, "teams.cockpit.header")

type CockpitHeaderProps = Pick<CockpitFrameModel, "week" | "weeks" | "rolledUpAt"> & { title: string }

export function CockpitHeader({ title, week, weeks, rolledUpAt }: CockpitHeaderProps) {
  const label = cockpitWeekLabel(weeks.find(({ monday }) => monday === week) ?? { monday: week, isHoliday: false })
  return (
    <header className="mb-5">
      <h1 className="font-display text-2xl font-medium text-ink">{title}</h1>
      <p className="mt-1 text-sm text-mute">
        {rolledUpAt ? t(".subtitle", { week: label, stamp: cockpitStamp(rolledUpAt) }) : t(".subtitle_no_stamp", { week: label })}
      </p>
    </header>
  )
}
