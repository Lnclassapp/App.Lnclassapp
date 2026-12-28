import type { ContentsModel } from "#contracts/teams/cockpit/contents.ts"
import contents from "#i18n/generated/teams/cockpit/contents.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ModalLink } from "#web/components/frame.tsx"
import { cx } from "#web/lib/cx.ts"
import { cockpitNumber, withQuery } from "../../cockpit-helper.ts"
import {
  contentsBadge,
  contentsCoverageTable,
  contentsDetails,
  contentsPercent,
  contentsPeriodLabel,
  contentsPointsDelta,
} from "../contents-helper.ts"
import { Empty } from "../empty.tsx"
import { CockpitScreen } from "../screen.tsx"
import { COCKPIT_PATHS } from "../tabs.tsx"

const t = scope(contents, "teams.cockpit.contents.show")
const CARD = "rounded-card border border-line bg-white"
const FIGURE = "font-display text-4xl tabular-nums text-ink"

export const ShowContents = (model: ContentsModel) => (
  <CockpitScreen tab="contents" pageTitle={t(".page_title")} title={t(".title")} model={model}>
    {model.totals.abandonmentRate === null ? (
      <Empty />
    ) : (
      <>
        <p className="mb-3 text-sm text-mute">{contentsPeriodLabel(model.from, model.to)}</p>
        <Indicators totals={model.totals} previousAbandonmentRate={model.previousAbandonmentRate} />
        <Weak {...model} />
        <Coverage coverage={model.coverage} labels={model.labels} />
        <p className="mt-3 text-sm text-mute">{t(".decision")}</p>
      </>
    )}
  </CockpitScreen>
)

const Indicators = ({ totals, previousAbandonmentRate }: Pick<ContentsModel, "totals" | "previousAbandonmentRate">) => (
  <div className="mb-5 grid gap-3 sm:grid-cols-3">
    <div data-kpi="enough" className={cx(CARD, "p-4")}>
      <p className="text-sm text-mute">{t(".kpis.enough.label")}</p>
      <p data-value="" className={FIGURE}>
        {cockpitNumber(totals.exercisesDoneEnough)}
      </p>
      <p className="text-xs text-mute">{t(".kpis.enough.note")}</p>
    </div>
    <div data-kpi="abandonment" className={cx(CARD, "p-4")}>
      <p className="text-sm text-mute">{t(".kpis.abandonment.label")}</p>
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span data-value="" className={FIGURE}>
          {contentsPercent(totals.abandonmentRate)}
        </span>
        <span className="text-sm font-medium tabular-nums text-ink">
          {contentsPointsDelta(totals.abandonmentRate, previousAbandonmentRate)}
        </span>
      </p>
      <p className="text-xs text-mute">{t(".kpis.abandonment.note")}</p>
    </div>
    <div data-kpi="lessons" className={cx(CARD, "p-4")}>
      <p className="text-sm text-mute">{t(".kpis.lessons.label")}</p>
      <p data-value="" className={FIGURE}>
        {cockpitNumber(totals.lessonsWithoutPractice)}
      </p>
      <p className="text-xs text-mute">{t(".kpis.lessons.note")}</p>
    </div>
  </div>
)

/** Les exercices à corriger, triés par séances perdues ; « Ouvrir » ouvre la correction du texte en fenêtre. */
const Weak = ({ rows, remaining, cappedTotal, week }: ContentsModel) => (
  <section aria-labelledby="weak_title" className="mb-5">
    <h2 id="weak_title" className="mb-1 text-sm font-medium text-ink">
      {t(".weak.title")}
    </h2>
    <p className="mb-2 text-xs text-mute">{t(".weak.rule")}</p>
    {rows.length === 0 ? (
      <div className={cx(CARD, "p-5 text-center text-sm text-mute")}>{t(".weak.none")}</div>
    ) : (
      <ul className={cx("divide-y divide-line", CARD)}>
        {rows.map((row) => (
          <WeakRow key={row.exerciseId} row={row} />
        ))}
      </ul>
    )}
    {remaining > 0 && (
      <p className="mt-2">
        <A
          href={withQuery(COCKPIT_PATHS.contents, { week, more: "1" })}
          className="inline-flex min-h-tap items-center rounded-ln px-4 text-sm font-medium text-brand-strong underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {t(".weak.more", { count: remaining })}
        </A>
      </p>
    )}
    {cappedTotal !== null && <p className="mt-2 text-sm text-mute">{t(".weak.capped", { count: rows.length, total: cappedTotal })}</p>}
  </section>
)

function WeakRow({ row }: { row: ContentsModel["rows"][number] }) {
  const badge = contentsBadge(row)
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span
        className={cx(
          "inline-flex size-12 shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums",
          badge.className,
        )}
      >
        <span aria-hidden="true">{badge.text}</span>
        <span className="sr-only">{badge.label}</span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-ink">{row.title}</p>
        <p className="text-xs text-mute">{contentsDetails(row)}</p>
      </div>
      <ModalLink
        href={`/teams/exercises/${row.exerciseId}/texte`}
        aria-label={t(".weak.open_label", { title: row.title })}
        className="inline-flex min-h-tap shrink-0 items-center rounded-ln px-3 text-sm font-medium text-brand-strong underline focus-visible:outline-2 focus-visible:outline-brand"
      >
        {t(".weak.open")}
      </ModalLink>
    </li>
  )
}

/** Les trous du programme : niveau par matière, « — » pour une matière absente du niveau. */
function Coverage({ coverage, labels }: Pick<ContentsModel, "coverage" | "labels">) {
  const { materials, rows } = contentsCoverageTable(coverage, labels)
  return (
    <section aria-labelledby="coverage_title" className="mb-3">
      <h2 id="coverage_title" className="mb-2 text-sm font-medium text-ink">
        {t(".coverage.title")}
      </h2>
      <div className={cx("overflow-x-auto", CARD)}>
        <table className="w-full border-separate border-spacing-0 text-left text-sm">
          <caption className="sr-only">{t(".coverage.caption")}</caption>
          <thead className="text-xs text-mute">
            <tr>
              <th scope="col" className="sticky left-0 bg-white px-3 py-2 font-normal">
                {t(".coverage.level")}
              </th>
              {materials.map((name) => (
                <th key={name} scope="col" className="px-3 py-2 text-right font-normal">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ level, cells }) => (
              <tr key={level} className="border-t border-line">
                <th scope="row" className="sticky left-0 bg-white px-3 py-2 font-normal text-ink">
                  {level}
                </th>
                {cells.map((cell, index) => (
                  <td key={materials[index]} className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-ink">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-mute">{t(".coverage.note")}</p>
    </section>
  )
}
