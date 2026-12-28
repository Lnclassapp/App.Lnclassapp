import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import cockpit from "#i18n/generated/teams/cockpit/shared.ts"
import { scope } from "#i18n/index.ts"
import { BAR_AREA, BAR_STEP, type CockpitWeek, cockpitBars, cockpitBarsLabel } from "../cockpit-helper.ts"

const t = scope(cockpit, "teams.cockpit.bars")

type BarsProps = {
  /** Une valeur par semaine, dans le même ordre. */
  series: readonly (number | null)[]
  weeks: readonly CockpitWeek[]
  selected: CalendarDate
}

/** Les barres s'étirent sur toute la carte ; les « vac. » sont du texte HTML pour ne pas être déformés. */
export function Bars({ series, weeks, selected }: BarsProps) {
  const bars = cockpitBars({ series, weeks, selected })
  const label = cockpitBarsLabel(
    bars.map(({ value }) => value),
    weeks.length,
  )
  return (
    <>
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${weeks.length * BAR_STEP} ${BAR_AREA}`}
        preserveAspectRatio="none"
        className="h-24 w-full"
      >
        {bars.map(({ monday, isSelected, isHoliday, x, y, width, height }) => (
          <rect
            key={monday}
            x={x}
            y={y}
            width={width}
            height={height}
            rx="2"
            className={isSelected ? "fill-brand" : isHoliday ? "fill-line" : "fill-mist stroke-line-strong"}
          />
        ))}
      </svg>
      <div data-bar-labels="" aria-hidden="true" className="flex text-2xs text-mute">
        {bars.map(({ monday, isHoliday }) => (
          <span key={monday} className="h-4 flex-1 text-center">
            {isHoliday && t(".holiday_short")}
          </span>
        ))}
      </div>
    </>
  )
}
