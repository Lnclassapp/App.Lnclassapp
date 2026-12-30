import type { SCHOOL_FILTERS, SchoolHealthRowModel, SchoolHealthsModel } from "#contracts/teams/cockpit/school-healths.ts"
import schoolHealth from "#i18n/generated/teams/cockpit/school_health.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { cx } from "#web/lib/cx.ts"
import { cockpitNumber, withQuery } from "../../cockpit-helper.ts"
import {
  PILL,
  SPARK_HEIGHT,
  SPARK_WIDTH,
  STROKE,
  schoolHealthChange,
  schoolHealthPoints,
  schoolHealthSeriesLabel,
} from "../../school-health-helper.ts"
import { Empty } from "../empty.tsx"
import { CockpitScreen } from "../screen.tsx"
import { COCKPIT_PATHS } from "../tabs.tsx"

/** Recopiées, mais vérifiées par le type : importer la valeur enverrait zod (22 Ko) au navigateur. */
const FILTERS: typeof SCHOOL_FILTERS = ["all", "down"]

const t = scope(schoolHealth, "teams.cockpit.school_healths.show")
const STATUSES = ["growing", "stable", "at_risk"] as const

export const ShowSchoolHealths = (model: SchoolHealthsModel) => (
  <CockpitScreen tab="school_health" pageTitle={t(".page_title")} title={t(".title")} model={model}>
    {model.total === 0 ? <Empty /> : <Schools {...model} />}
  </CockpitScreen>
)

const Schools = ({ filter, counts, rows, remaining, cappedTotal, week }: SchoolHealthsModel) => (
  <>
    {/* biome-ignore lint/a11y/useSemanticElements: les liens de Rails, dans un groupe nommé */}
    <div className="mb-4 flex gap-2" role="group" aria-label={t(".filter_label")}>
      {FILTERS.map((key) => (
        <A
          key={key}
          href={withQuery(COCKPIT_PATHS.school_health, { week, filter: key === "all" ? null : key })}
          aria-current={filter === key ? "true" : undefined}
          className={cx(
            "inline-flex min-h-tap items-center rounded-ln border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand",
            filter === key ? "border-brand bg-brand-soft text-ink" : "border-line bg-white text-mute",
          )}
        >
          {t(`.filter_${key}`)}
        </A>
      ))}
    </div>
    <div className="mb-5 grid gap-3 sm:grid-cols-3">
      {STATUSES.map((status) => (
        <div key={status} className="rounded-card border border-line bg-white p-4">
          <p className="text-sm text-mute">{t(`.status.${status}`)}</p>
          <p className="font-display text-4xl tabular-nums text-ink" data-status-count={status}>
            {counts[status]}
          </p>
          <p className="text-xs text-mute">{t(`.status_note.${status}`)}</p>
        </div>
      ))}
    </div>
    <h2 className="mb-2 text-sm font-medium text-ink">{t(".by_school")}</h2>
    {rows.length === 0 ? <Empty /> : <SchoolTable rows={rows} />}
    {remaining > 0 && (
      <p className="mt-3">
        <A
          href={withQuery(COCKPIT_PATHS.school_health, { week, filter: filter === "all" ? null : filter, more: "1" })}
          className="inline-flex min-h-tap items-center rounded-ln px-4 text-sm font-medium text-brand-strong underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {t(".more", { count: remaining })}
        </A>
      </p>
    )}
    {cappedTotal !== null && <p className="mt-3 text-sm text-mute">{t(".capped", { count: rows.length, total: cappedTotal })}</p>}
    <p className="mt-3 text-xs text-mute">{t(".note")}</p>
    <p className="mt-3 text-sm text-mute">{t(".decision")}</p>
  </>
)

const SchoolTable = ({ rows }: Pick<SchoolHealthsModel, "rows">) => (
  <div className="overflow-x-auto rounded-card border border-line bg-white">
    <table className="w-full border-separate border-spacing-0 text-left text-sm">
      <caption className="sr-only">{t(".caption")}</caption>
      <thead className="text-xs text-mute">
        <tr>
          <th scope="col" className="sticky left-0 bg-white px-3 py-2 font-normal">
            {t(".columns.school")}
          </th>
          <th scope="col" className="hidden px-3 py-2 font-normal sm:table-cell">
            {t(".columns.drena")}
          </th>
          <th scope="col" className="px-3 py-2 text-right font-normal">
            {t(".columns.learners")}
          </th>
          <th scope="col" className="px-3 py-2 font-normal">
            {t(".columns.trend")}
          </th>
          <th scope="col" className="px-3 py-2 text-right font-normal">
            {t(".columns.teachers")}
          </th>
          <th scope="col" className="hidden px-3 py-2 text-right font-normal sm:table-cell">
            {t(".columns.classes")}
          </th>
          <th scope="col" className="px-3 py-2 font-normal">
            {t(".columns.next_step")}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <SchoolRow key={row.publicId} {...row} />
        ))}
      </tbody>
    </table>
  </div>
)

const SchoolRow = ({ publicId, name, drena, learners, series, status, change, nextStep, ...counts }: SchoolHealthRowModel) => (
  <tr className="border-t border-line">
    <th scope="row" className="sticky left-0 bg-white px-3 py-2 font-normal text-ink">
      {name}
    </th>
    <td className="hidden px-3 py-2 text-mute sm:table-cell">{drena}</td>
    <td className="px-3 py-2 text-right tabular-nums text-ink">{cockpitNumber(learners)}</td>
    <td className="whitespace-nowrap px-3 py-2">
      <svg
        role="img"
        aria-label={schoolHealthSeriesLabel(series)}
        viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
        className="inline-block h-6 w-20 align-middle"
      >
        <polyline fill="none" strokeWidth="2" points={schoolHealthPoints(series)} className={STROKE[status]} />
      </svg>{" "}
      <span className={cx("ml-1 inline-flex items-center rounded-ln px-2 py-0.5 text-xs font-medium tabular-nums", PILL[status])}>
        {`${t(`.status.${status}`)} · ${schoolHealthChange(change)}`}
      </span>
    </td>
    <td className="px-3 py-2 text-right tabular-nums text-ink">{`${counts.teachersActive} / ${counts.teachersTotal}`}</td>
    <td className="hidden px-3 py-2 text-right tabular-nums text-ink sm:table-cell">
      {`${counts.classesActive} / ${counts.classesTotal}`}
    </td>
    <td className="px-3 py-2">
      <A
        href={`/teams/schools/${publicId}/follow-up`}
        className="inline-flex min-h-tap items-center whitespace-nowrap text-brand-strong underline focus-visible:outline-2 focus-visible:outline-brand"
      >
        {t(`.next_step.${nextStep}`)}
      </A>
    </td>
  </tr>
)
