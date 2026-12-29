import type { FUNNEL_POPULATIONS, FunnelsModel } from "#contracts/teams/cockpit/funnels.ts"
import funnel from "#i18n/generated/teams/cockpit/funnel.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Card } from "#web/components/card.tsx"
import { cx } from "#web/lib/cx.ts"
import { funnelBarWidth, funnelDays, funnelPercent, funnelStudentRows } from "../../cockpit-funnel-helper.ts"
import { cockpitNumber, MINUS, withQuery } from "../../cockpit-helper.ts"
import { Empty } from "../empty.tsx"
import { CockpitScreen } from "../screen.tsx"
import { COCKPIT_PATHS } from "../tabs.tsx"

/** Recopiées, mais vérifiées par le type : importer la valeur enverrait zod (22 Ko) au navigateur. */
const POPULATIONS: typeof FUNNEL_POPULATIONS = ["teachers", "students"]

const t = scope(funnel, "teams.cockpit.funnels.show")

type TeacherFunnel = Extract<FunnelsModel, { population: "teachers" }>["funnel"]
type StepProps = {
  label: string
  count: number | null
  share: number | null
  /** La part de l'étape précédente, puis le délai médian ; vide pour la première marche. */
  notes: string[]
}

export function ShowFunnels(model: FunnelsModel) {
  const { population, from, to, askedWeek } = model
  const steps = population === "teachers" ? teacherSteps(model.funnel) : studentSteps(model.steps)
  const isEmpty = !steps.some(({ count }) => count !== null && count > 0)
  return (
    <CockpitScreen tab="funnel" pageTitle={t(".page_title")} title={t(".title")} model={model}>
      <nav aria-label={t(".toggle_label")} className="mb-4 flex gap-2">
        {POPULATIONS.map((key) => (
          <A
            key={key}
            href={withQuery(COCKPIT_PATHS.funnel, { population: key === "teachers" ? null : key, week: askedWeek })}
            aria-current={key === population ? "true" : undefined}
            className={cx(
              "inline-flex min-h-tap items-center rounded-full border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
              key === population ? "border-brand bg-brand-soft text-ink" : "border-line bg-white text-mute hover:text-ink",
            )}
          >
            {t(`.population.${key}`)}
          </A>
        ))}
      </nav>
      <h2 className="font-display text-lg font-medium text-ink">{t(`.question_${population}`)}</h2>
      <p className="mb-3 text-sm text-mute">{t(`.window_${population}`, { from: l(from, "%-d %b"), to: l(to, "%-d %b") })}</p>
      {isEmpty ? (
        <Empty />
      ) : (
        <>
          <Card>
            <ol id="funnel" className="divide-y divide-line">
              {steps.map((step) => (
                <Step key={step.label} {...step} />
              ))}
            </ol>
            <p className="mt-3 text-xs text-mute">{t(`.note_${population}`)}</p>
          </Card>
          {population === "teachers" && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Drops drops={model.funnel.drops} />
              <Channels channels={model.funnel.channels} />
            </div>
          )}
        </>
      )}
      <p className="mt-5 text-sm text-mute">{t(`.decision_${population}`)}</p>
    </CockpitScreen>
  )
}

const ofPrevious = (index: number, conversion: number | null): string[] =>
  index === 0 || conversion === null ? [] : [t(".of_previous", { percent: funnelPercent(conversion) })]

const teacherSteps = ({ steps }: TeacherFunnel): StepProps[] =>
  steps.map(({ step, count, share, conversion, medianDays }, index) => ({
    label: t(`.steps.teachers.${step}`),
    count,
    share,
    notes: index === 0 ? [] : [...ofPrevious(index, conversion), t(".median", { days: funnelDays(medianDays) })],
  }))

const studentSteps = (steps: Extract<FunnelsModel, { population: "students" }>["steps"]): StepProps[] =>
  funnelStudentRows(steps).map(({ step, count, share, conversion }, index) => ({
    label: t(`.steps.students.${step}`),
    count,
    share,
    notes: ofPrevious(index, conversion),
  }))

const Step = ({ label, count, share, notes }: StepProps) => (
  <li className="py-3">
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-sm text-ink">{label}</span>
      <span className="text-sm font-medium tabular-nums text-ink">
        {cockpitNumber(count)} <span className="text-xs font-normal text-mute">· {funnelPercent(share)}</span>
      </span>
    </div>
    <div
      className="mt-2 h-2 rounded-full bg-mist"
      role="img"
      aria-label={t(".bar_label", { step: label, count: cockpitNumber(count), percent: funnelPercent(share) })}
    >
      <div className={cx("h-2 rounded-full bg-brand", funnelBarWidth(share))} />
    </div>
    {notes.length > 0 && <p className="mt-1 text-xs text-mute">{notes.join(" · ")}</p>}
  </li>
)

const Drops = ({ drops }: Pick<TeacherFunnel, "drops">) => (
  <section id="drops">
    <Card title={t(".drops.title")}>
      {drops.length === 0 ? (
        <p className="text-sm text-mute">{t(".drops.none")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {drops.map(({ from, to, lost, rate }) => (
            <li key={from} className="py-2">
              <p className="text-sm font-medium text-ink tabular-nums">
                {`↓ ${MINUS}${funnelPercent(rate)} · ${t(".drops.pair", { from: t(`.steps.teachers.${from}`), to: t(`.steps.teachers.${to}`) })}`}
              </p>
              <p className="text-xs text-mute">{t(".drops.lost", { count: lost })}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  </section>
)

const Channels = ({ channels }: Pick<TeacherFunnel, "channels">) => (
  <section id="channels">
    <Card title={t(".channels.title")}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{t(".channels.caption")}</caption>
          <thead className="text-xs text-mute">
            <tr>
              <th scope="col" className="py-2 pr-3 font-normal">
                {t(".channels.channel")}
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-normal">
                {t(".channels.signups")}
              </th>
              <th scope="col" className="py-2 text-right font-normal">
                {t(".channels.active")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {channels.map(({ channel, signups, activeRate }) => (
              <tr key={channel}>
                <td className="py-2 pr-3 text-ink">{t.maybe(`.channels.names.${channel}`) ?? t(".channels.names.other")}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{cockpitNumber(signups)}</td>
                <td className="py-2 text-right tabular-nums">{funnelPercent(activeRate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  </section>
)
