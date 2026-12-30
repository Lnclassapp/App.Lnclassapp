import { FeatureVerdict } from "@lnclass/domain/analytics/entities/feature-verdict"
import { FeatureUsageReadPort } from "@lnclass/domain/analytics/ports/feature-usage-read-port"
import type { FeatureRowModel, FeaturesModel, FeatureUsageModel } from "#contracts/teams/cockpit/features.ts"
import features from "#i18n/generated/teams/cockpit/features.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge } from "#web/components/badge.tsx"
import { cx } from "#web/lib/cx.ts"
import { DASH, dayLabel, withQuery } from "../../cockpit-helper.ts"
import { FrameError } from "../../dashboards/frame-error.tsx"
import { Empty } from "../empty.tsx"
import { featureBarWidth, featureDays, featurePercent, VERDICT_TONES } from "../features-helper.ts"
import { CockpitScreen } from "../screen.tsx"
import { COCKPIT_PATHS } from "../tabs.tsx"

const t = scope(features, "teams.cockpit.features.show")
const tVerdict = scope(features, "teams.cockpit.features.verdicts")

export const ShowFeatures = (model: FeaturesModel) => (
  <CockpitScreen tab="features" pageTitle={t(".page_title")} title={t(".title")} model={model} extra={{ population: model.population }}>
    {/* biome-ignore lint/a11y/useSemanticElements: les liens de Rails, dans un groupe nommé */}
    <div role="group" aria-label={t(".population.label")} className="mb-5 flex gap-2">
      {FeatureUsageReadPort.SEGMENTS.map((population) => (
        <A
          key={population}
          href={withQuery(COCKPIT_PATHS.features, { week: model.week, population })}
          aria-current={population === model.population ? "true" : undefined}
          className={cx(
            "inline-flex min-h-tap items-center rounded-ln px-5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand",
            population === model.population ? "bg-ink text-white" : "bg-mist text-ink hover:bg-line",
          )}
        >
          {t(`.population.${population}`)}
        </A>
      ))}
    </div>
    {model.failed ? (
      <FrameError />
    ) : (
      <>
        {model.usage.base === 0 ? <Empty /> : <Usage population={model.population} usage={model.usage} />}
        <Doors doors={model.usage.doors} />
      </>
    )}
    <p className="mt-4 text-sm text-mute">{t(".decision")}</p>
  </CockpitScreen>
)

function Usage({ population, usage }: { population: FeaturesModel["population"]; usage: FeatureUsageModel }) {
  const { from, to, base, rows } = usage
  const { CORE_ADOPTION, RETENTION_FLOOR, MIN_BASE } = FeatureVerdict
  return (
    <>
      <p className="mb-3 text-sm text-mute">
        {t(".period", { from: dayLabel(from), to: dayLabel(to) })} · {t(`.base.${population}`, { count: base })}
      </p>
      <section className="mb-5 rounded-card border border-line bg-white p-5">
        <div className="overflow-x-auto">
          <table className="w-full min-w-160 text-sm tabular-nums">
            <caption className="sr-only">{t(`.table.caption.${population}`)}</caption>
            <thead>
              <tr className="text-left text-xs text-mute">
                <th scope="col" className="py-2 pr-3 font-medium">
                  {t(".table.feature")}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t(".table.adoption")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t(".table.days")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t(".table.retention")}
                </th>
                <th scope="col" className="py-2 pl-3 font-medium">
                  {t(".table.verdict")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => (
                <Row key={row.feature} {...row} />
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p data-verdict-legend="" className="mb-5 text-xs text-mute">
        {t(".legend", { adoption: featurePercent(CORE_ADOPTION), retention: featurePercent(RETENTION_FLOOR), base: MIN_BASE })}
      </p>
    </>
  )
}

const Row = ({ feature, adoption, activeDays, retention, verdict }: FeatureRowModel) => (
  <tr>
    <th scope="row" className="py-3 pr-3 text-left font-medium text-ink">
      {t(`.features.${feature}.name`)}
      <span className="block text-xs font-normal text-mute">{t(`.features.${feature}.counts`)}</span>
    </th>
    <td className="px-3 py-3">{adoption === null ? <span className="text-mute">{DASH}</span> : <Adoption value={adoption} />}</td>
    <td className="px-3 py-3 text-right text-ink">{featureDays(activeDays)}</td>
    <td className="px-3 py-3 text-right text-ink">{featurePercent(retention)}</td>
    <td className="py-3 pl-3">
      {verdict === null ? (
        DASH
      ) : (
        <Badge tone={VERDICT_TONES[verdict]} size="sm">
          {tVerdict(`.${verdict}`)}
        </Badge>
      )}
    </td>
  </tr>
)

const Adoption = ({ value }: { value: number }) => (
  <div className="flex items-center gap-2">
    <svg
      viewBox="0 0 100 8"
      preserveAspectRatio="none"
      role="img"
      aria-label={t(".table.adoption_label", { value: featurePercent(value) })}
      className="h-2 w-24 shrink-0"
    >
      <rect x="0" y="0" width="100" height="8" rx="2" className="fill-mist" />
      <rect x="0" y="0" width={featureBarWidth(value)} height="8" rx="2" className="fill-brand" />
    </svg>
    <span aria-hidden="true" className="text-ink">
      {featurePercent(value)}
    </span>
  </div>
)

/** Toujours listées : une porte sans clic dit « 0 intérêt ». */
const Doors = ({ doors }: Pick<FeatureUsageModel, "doors">) => (
  <section data-doors="" className="mb-5 rounded-card border border-line bg-white p-5" aria-labelledby="features-doors">
    <h2 id="features-doors" className="text-base font-medium text-ink">
      {t(".doors.title")}
    </h2>
    <p className="mt-1 text-sm text-mute">{t(".doors.note")}</p>
    <ul className="mt-3 divide-y divide-line">
      {doors.map(({ door, count }) => (
        <li key={door} className="flex items-baseline justify-between gap-3 py-3">
          <div>
            <span data-door-name="" className="text-sm font-medium text-ink">
              {t(`.doors.${door}.name`)}
            </span>
            <span className="block text-xs text-mute">{t(`.doors.${door}.hint`)}</span>
          </div>
          <span data-door-count="" className="shrink-0 text-sm tabular-nums text-ink">
            {t(".doors.count", { count })}
          </span>
        </li>
      ))}
    </ul>
  </section>
)
