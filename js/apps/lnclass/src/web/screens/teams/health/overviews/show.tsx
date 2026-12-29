import type { HealthModel, HealthOverviewModel } from "#contracts/teams/health/overviews.ts"
import health from "#i18n/generated/teams/health.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { CockpitTabs } from "../../cockpit/tabs.tsx"
import { cockpitNumber } from "../../cockpit-helper.ts"
import { FrameError } from "../../dashboards/frame-error.tsx"
import { healthDay, healthDuration, healthErrorPercent, healthNightlyValue, healthPercent, healthScreenLabel } from "../overviews-helper.ts"
import { MISSION_CONTROL_LINK, Tile } from "./tile.tsx"

const t = scope(health, "teams.health.overviews.show")
const MISSION_CONTROL = "/teams/jobs"

export const ShowHealth = (model: HealthOverviewModel) => (
  <Shell title={t(".page_title")} navKey="dashboard">
    <header className="mb-5">
      <h1 className="font-display text-2xl font-medium text-ink">{t(".title")}</h1>
      <p className="mt-1 text-sm text-mute">
        {t(".subtitle")}
        {!model.failed && model.firstSampleAt && ` · ${t(".since", { day: healthDay(model.firstSampleAt) })}`}
      </p>
    </header>
    <CockpitTabs current="health" week={model.askedWeek} />
    {model.failed ? (
      <FrameError />
    ) : (
      <>
        {!model.isMeasured && <NotMeasured firstSampleAt={model.firstSampleAt} />}
        <Tiles {...model} />
        <Slowest slowest={model.slowest} />
        <ToTreat toTreat={model.toTreat} />
      </>
    )}
    <p className="mt-4 text-sm text-mute">{t(".decision")}</p>
  </Shell>
)

const NotMeasured = ({ firstSampleAt }: Pick<HealthModel, "firstSampleAt">) => (
  <div data-empty="" className="mb-5 rounded-card border border-line bg-white p-5 text-center">
    <p className="font-display text-4xl text-mute" aria-hidden="true">
      —
    </p>
    <p className="mt-2 text-sm text-ink">{t(".empty.title")}</p>
    <p className="mt-1 text-sm text-mute">{firstSampleAt ? t(".empty.since", { day: healthDay(firstSampleAt) }) : t(".empty.never")}</p>
  </div>
)

/** « — » quand la mesure manque, jamais 0 %. */
function Tiles(model: HealthModel) {
  const { withinBudgetPercent, pushDeliveredPercent, failedJobsTotal } = model
  return (
    <section aria-label={t(".tiles_label")} className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Tile
        name="screens"
        title={t(".tiles.screens.title")}
        value={healthPercent(withinBudgetPercent)}
        note={
          withinBudgetPercent === null
            ? t(".tiles.screens.none")
            : t(".tiles.screens.note", { within: model.withinBudgetCount, total: model.countedScreens })
        }
      />
      <Tile
        name="errors"
        title={t(".tiles.errors.title")}
        value={healthErrorPercent(model.serverErrorPercent, model.serverErrors)}
        note={model.isMeasured ? t(".tiles.errors.note") : t(".tiles.errors.none")}
      />
      <Tile
        name="jobs"
        title={t(".tiles.jobs.title")}
        value={failedJobsTotal}
        note={failedJobsTotal === 0 ? t(".tiles.jobs.note_none") : t(".tiles.jobs.note_one")}
        link={{ text: t(".tiles.jobs.open"), href: MISSION_CONTROL }}
      />
      <Tile
        name="push"
        title={t(".tiles.push.title")}
        value={healthPercent(pushDeliveredPercent)}
        note={
          pushDeliveredPercent === null
            ? t(".tiles.push.none")
            : t(".tiles.push.note", { failed: model.pushFailed, attempted: model.pushAttempted })
        }
      />
      <Tile
        name="nightly"
        title={t(".tiles.nightly.title")}
        valueClass="text-2xl"
        value={healthNightlyValue(model)}
        note={model.nightlyStatus === "unknown" ? t(".tiles.nightly.none") : t(".tiles.nightly.note")}
      />
    </section>
  )
}

const Slowest = ({ slowest }: Pick<HealthModel, "slowest">) => (
  <section aria-labelledby="health-slowest" className="mb-5 rounded-card border border-line bg-white p-5">
    <h2 id="health-slowest" className="text-base font-medium text-ink">
      {t(".slowest.title")}
    </h2>
    <p className="mt-1 text-sm text-mute">{t(".slowest.note")}</p>
    {slowest.length === 0 ? (
      <p data-slowest-empty="" className="mt-3 text-sm text-mute">
        {t(".slowest.empty")}
      </p>
    ) : (
      <ul data-slowest="" className="mt-3 divide-y divide-line">
        {slowest.map(({ key, requests, p95, shareUnderBudget, isWithinBudget }) => (
          <li key={key} className="flex items-baseline justify-between gap-3 py-3">
            <div>
              <span className="text-sm font-medium text-ink">{healthScreenLabel(key)}</span>
              {!isWithinBudget && (
                <>
                  {" "}
                  <Badge tone="warning" size="sm">
                    {t(".slowest.over")}
                  </Badge>
                </>
              )}
              <span className="block text-xs text-mute">
                {t(".slowest.share", { share: healthPercent(shareUnderBudget * 100) })} ·{" "}
                {t(".slowest.requests", { count: requests, number: cockpitNumber(requests) })}
              </span>
            </div>
            <span className="shrink-0 text-sm tabular-nums text-ink">{healthDuration(p95)}</span>
          </li>
        ))}
      </ul>
    )}
  </section>
)

const ToTreat = ({ toTreat }: Pick<HealthModel, "toTreat">) => (
  <section data-to-treat="" aria-labelledby="health-to-treat" className="mb-5 rounded-card border border-line bg-white p-5">
    <h2 id="health-to-treat" className="text-base font-medium text-ink">
      {t(".to_treat.title")}
    </h2>
    {toTreat.length === 0 ? (
      <p className="mt-2 text-sm text-mute">{t(".to_treat.empty")}</p>
    ) : (
      <ul className="mt-3 divide-y divide-line">
        {toTreat.map((item) => (
          <li
            key={item.kind === "failed_jobs" ? item.className : item.kind}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 text-sm text-ink"
          >
            <Item item={item} />
          </li>
        ))}
      </ul>
    )}
  </section>
)

function Item({ item }: { item: HealthModel["toTreat"][number] }) {
  if (item.kind === "nightly_late") return <span>{t(".to_treat.nightly_late", { count: item.days })}</span>
  if (item.kind === "nightly_failed") return <span>{t(".to_treat.nightly_failed")}</span>
  return (
    <>
      <span>{t(".to_treat.failed_jobs", { count: item.count, class_name: item.className })}</span>
      <A href={MISSION_CONTROL} className={cx(MISSION_CONTROL_LINK, "shrink-0")}>
        {t(".to_treat.open")}
      </A>
    </>
  )
}
