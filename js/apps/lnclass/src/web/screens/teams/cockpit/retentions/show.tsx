import { RetentionReadPort } from "@lnclass/domain/analytics/ports/retention-read-port"
import { parameterize } from "@lnclass/domain/shared/natural-key"
import type { RetentionsModel } from "#contracts/teams/cockpit/retentions.ts"
import retention from "#i18n/generated/teams/cockpit/retention.ts"
import { roundHalfUp, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { cx } from "#web/lib/cx.ts"
import { cockpitNumber, dayLabel, withQuery } from "../../cockpit-helper.ts"
import { Empty } from "../empty.tsx"
import { FilterForm } from "../filter-form.tsx"
import { curveX, RETENTION_GRIDLINES, retentionCell, retentionCurvePoints, retentionSinceLabel } from "../retentions-helper.ts"
import { CockpitScreen } from "../screen.tsx"
import { COCKPIT_PATHS } from "../tabs.tsx"

const t = scope(retention, "teams.cockpit.retentions.show")
const { POPULATIONS, SPLITS, STEPS: LAST_STEP } = RetentionReadPort
const STEPS = Array.from({ length: LAST_STEP }, (_, index) => index + 1)

export const ShowRetentions = (model: RetentionsModel) => (
  <CockpitScreen
    tab="retention"
    pageTitle={t(".page_title")}
    title={t(".title")}
    model={model}
    extra={{ population: model.population, split: model.split }}
  >
    <Filters {...model} />
    {model.segments.length === 0 ? <Empty /> : <Cohorts {...model} />}
    <p className="mt-4 text-sm text-mute">{t(".decision")}</p>
  </CockpitScreen>
)

const Filters = ({ population, split, askedWeek }: RetentionsModel) => (
  <div className="mb-5 space-y-3">
    {/* biome-ignore lint/a11y/useSemanticElements: les liens de Rails, dans un groupe nommé */}
    <div role="group" aria-label={t(".population.label")} className="flex gap-2">
      {POPULATIONS.map((key) => (
        <A
          key={key}
          href={withQuery(COCKPIT_PATHS.retention, { week: askedWeek, population: key, split })}
          aria-current={key === population ? "true" : undefined}
          className={cx(
            "inline-flex min-h-tap items-center rounded-ln px-5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand",
            key === population ? "bg-ink text-white" : "bg-mist text-ink hover:bg-line",
          )}
        >
          {t(`.population.${key}`)}
        </A>
      ))}
    </div>
    <FilterForm
      action={COCKPIT_PATHS.retention}
      hidden={{ population, week: askedWeek }}
      id="retention_split"
      name="split"
      label={t(".split.label")}
      apply={t(".split.apply")}
      value={split}
      options={SPLITS.map((key) => ({ value: key, label: t(`.split.${key}`) }))}
    />
  </div>
)

function Cohorts({ population, split, segments, hiddenSegments, curve }: RetentionsModel) {
  const definition = t(`.definition.${population}`)
  return (
    <>
      {curve && <Curve curve={curve} definition={definition} />}
      {segments.map(({ name, cohorts }) => (
        <Segment
          key={name ?? ""}
          id={`segment-${parameterize(name ?? "") || "none"}`}
          heading={name ?? (split === "all" ? t(".segment_all") : t(".segment_unknown"))}
          cohorts={cohorts}
        />
      ))}
      {hiddenSegments > 0 && <p className="mb-3 text-sm text-mute">{t(".hidden_segments", { count: hiddenSegments })}</p>}
      <p id="retention-definition" className="mb-2 text-sm text-mute">
        {definition} {t(".table.legend")}
      </p>
      {population === "teachers" && <p className="mb-2 text-sm text-mute">{t(".teacher_since", { date: retentionSinceLabel() })}</p>}
    </>
  )
}

function Curve({ curve: { monday, rates }, definition }: { curve: NonNullable<RetentionsModel["curve"]>; definition: string }) {
  const texts = { cohort: dayLabel(monday), rate: roundHalfUp(rates.at(-1) ?? 0), step: LAST_STEP }
  return (
    <section className="mb-5 rounded-card border border-line bg-white p-5">
      <h2 className="text-base font-medium text-ink">{t(".curve.title", texts)}</h2>
      <p className="mt-1 text-sm text-mute">{definition}</p>
      <svg viewBox="0 0 640 220" role="img" className="mt-3 h-auto w-full max-w-2xl" aria-label={t(".curve.aria_label", texts)}>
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
        <polyline fill="none" strokeWidth="3" className="stroke-brand" points={retentionCurvePoints(rates)} />
        {[0, ...STEPS].map((step) => (
          <text key={step} x={curveX(step, LAST_STEP + 1)} y="216" textAnchor="middle" className="fill-mute text-2xs">
            {step === 0 ? "S0" : `S+${step}`}
          </text>
        ))}
      </svg>
      <p className="mt-2 text-xs text-mute">{t(".curve.note")}</p>
    </section>
  )
}

type SegmentProps = { id: string; heading: string; cohorts: RetentionsModel["segments"][number]["cohorts"] }

const Segment = ({ id, heading, cohorts }: SegmentProps) => (
  <section className="mb-5 rounded-card border border-line bg-white p-5" aria-labelledby={id}>
    <h3 id={id} className="text-base font-medium text-ink">
      {heading}
    </h3>
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-sm tabular-nums" aria-describedby="retention-definition">
        <caption className="sr-only">{t(".table.caption", { segment: heading })}</caption>
        <thead>
          <tr className="text-left text-xs text-mute">
            <th scope="col" className="py-2 pr-3 font-medium">
              {t(".table.cohort")}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {t(".table.size")}
            </th>
            {STEPS.map((step) => (
              <th key={step} scope="col" className="px-2 py-2 text-center font-medium">
                {`S+${step}`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cohorts.map(({ monday, size, cells }) => (
            <tr key={monday}>
              <th scope="row" className="py-1 pr-3 text-left font-medium text-ink whitespace-nowrap">
                {dayLabel(monday)}
              </th>
              <td className="px-3 py-1 text-right text-ink">{cockpitNumber(size)}</td>
              {STEPS.map((step) => {
                const { text, className } = retentionCell(cells[step - 1] ?? null)
                return (
                  <td key={step} className={cx("min-w-14 px-2 py-1 text-center whitespace-nowrap", className)}>
                    {text}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </section>
)
