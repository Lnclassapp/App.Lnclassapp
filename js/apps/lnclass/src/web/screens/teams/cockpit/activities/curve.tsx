import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { ActivityActivesModel, ActivityModel } from "#contracts/teams/cockpit/activities.ts"
import activity from "#i18n/generated/teams/cockpit/activity.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { cockpitNumber, DASH, dayLabel, withQuery } from "../../cockpit-helper.ts"
import {
  activityAxisLabels,
  activityCurveLabel,
  activityCurveMax,
  activityCurveSegments,
  activityGridlines,
  activityLivePoint,
} from "../activity-helper.ts"
import { COCKPIT_PATHS } from "../tabs.tsx"

const t = scope(activity, "teams.cockpit.activities.curve")
const ROWS_SHOWN = 31
/** Le DAU se dessine en dernier, au-dessus des deux autres. */
const LINES = [
  { measure: "mau", stroke: { strokeWidth: 2, strokeDasharray: "2 4", className: "stroke-ink" } },
  { measure: "wau", stroke: { strokeWidth: 2, strokeDasharray: "6 4", className: "stroke-mute" } },
  { measure: "dau", stroke: { strokeWidth: 3, className: "stroke-brand" } },
] as const

type CurveProps = Pick<ActivityModel, "allDays" | "query"> & { days: readonly CalendarDate[]; actives: ActivityActivesModel }

/** Un jour sans mesure coupe les lignes ; le jour en cours n'est qu'un point, sur le DAU. */
export const Curve = ({ days, actives, allDays, query }: CurveProps) => (
  <div className="mt-3 rounded-card border border-line bg-white p-4">
    <Chart days={days} actives={actives} />
    <ul className="mt-2 flex gap-4 text-xs text-mute">
      {(["dau", "wau", "mau"] as const).map((measure) => (
        <li key={measure}>{t(`.legend.${measure}`)}</li>
      ))}
    </ul>
    <details className="mt-3 text-sm text-ink" open={allDays}>
      <summary className="flex min-h-tap cursor-pointer items-center focus-visible:outline-2 focus-visible:outline-brand">
        {t(".details")}
      </summary>
      <Figures days={days} actives={actives} allDays={allDays} query={query} />
    </details>
  </div>
)

function Chart({ days, actives: { series, liveDau } }: Pick<CurveProps, "days" | "actives">) {
  const max = activityCurveMax(series, liveDau)
  const live = activityLivePoint(days, liveDau, max)
  const gridlines = activityGridlines(max)
  const labels = activityAxisLabels(days)
  return (
    <svg
      viewBox="0 0 640 220"
      role="img"
      preserveAspectRatio="none"
      className="mt-3 h-auto w-full"
      aria-label={activityCurveLabel(series, days.length)}
    >
      <g className="stroke-line">
        {gridlines.map(({ y }) => (
          <line key={y} x1="40" y1={y} x2="630" y2={y} />
        ))}
      </g>
      {gridlines.map(({ value, y }) => (
        <text key={y} x="36" y={y + 4} textAnchor="end" className="fill-mute text-2xs">
          {cockpitNumber(value)}
        </text>
      ))}
      {LINES.map(({ measure, stroke }) =>
        activityCurveSegments({ days, series, measure, max }).map((points) => (
          <polyline key={`${measure} ${points}`} fill="none" {...stroke} points={points} />
        )),
      )}
      {live && <circle cx={live.x} cy={live.y} r="4" strokeWidth="2" className="fill-white stroke-brand" />}
      {labels.map(({ x, label }, index) => (
        <text
          key={x}
          x={x}
          y="216"
          textAnchor={index === 0 ? "start" : index === labels.length - 1 ? "end" : "middle"}
          className="fill-mute text-2xs"
        >
          {label}
        </text>
      ))}
    </svg>
  )
}

function Figures({ days, actives: { series, liveDau }, allDays, query }: CurveProps) {
  const rows = series.toReversed()
  const shown = allDays ? rows : rows.slice(0, ROWS_SHOWN)
  const today = days.at(-1)
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">{t(".caption")}</caption>
          <thead>
            <tr className="text-left text-xs text-mute">
              <th scope="col" className="py-2 pr-3 font-medium">
                {t(".day")}
              </th>
              {["DAU", "WAU", "MAU"].map((measure) => (
                <th key={measure} scope="col" className="px-3 py-2 text-right font-medium">
                  {measure}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {liveDau !== null && today && (
              <tr>
                <DayCell>{`${dayLabel(today)} · ${t(".live")}`}</DayCell>
                <td className="px-3 py-1 text-right">{cockpitNumber(liveDau)}</td>
                <td className="px-3 py-1 text-right text-mute">{DASH}</td>
                <td className="px-3 py-1 text-right text-mute">{DASH}</td>
              </tr>
            )}
            {shown.map(({ day, dau, wau, mau }) => (
              <tr key={day}>
                <DayCell>{dayLabel(day)}</DayCell>
                <td className="px-3 py-1 text-right">{cockpitNumber(dau)}</td>
                <td className="px-3 py-1 text-right">{cockpitNumber(wau)}</td>
                <td className="px-3 py-1 text-right">{cockpitNumber(mau)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length < rows.length && (
        <p className="mt-2">
          <A
            href={withQuery(COCKPIT_PATHS.activity, { ...query, all_days: "1" })}
            className="inline-flex min-h-tap items-center text-sm text-brand-strong underline focus-visible:outline-2 focus-visible:outline-brand"
          >
            {t(".more", { count: rows.length - shown.length })}
          </A>
        </p>
      )}
    </>
  )
}

const DayCell = ({ children }: { children: string }) => (
  <th scope="row" className="py-1 pr-3 text-left font-medium whitespace-nowrap">
    {children}
  </th>
)
