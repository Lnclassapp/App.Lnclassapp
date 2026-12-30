import { type CockpitSummaryModel, LEVERS, type LeverKey, type LeverModel } from "#contracts/teams/dashboards.ts"
import cockpit from "#i18n/generated/teams/cockpit/cockpit.ts"
import { numberWithPrecision, roundHalfUp, scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { arrowOf, cockpitNumber, DASH, NBSP, signOf } from "../../cockpit-helper.ts"
import { Delta } from "../delta.tsx"

const t = scope(cockpit, "teams.cockpit.cockpit.levers")

/** L'adresse de l'onglet qui explique chaque levier. */
export type LeverLinks = Readonly<Record<LeverKey, string>>

const percent = (value: number): string => t(".percent", { value: numberWithPrecision(value, { precision: 0 }), nbsp: NBSP })

/** Chaque carte renvoie à l'onglet qui l'explique ; un taux varie en points, « — » sans donnée. */
export const Levers = ({ levers, links }: { levers: CockpitSummaryModel["levers"]; links: LeverLinks }) => (
  <section aria-labelledby="levers_title">
    <h2 id="levers_title" className="mb-2 text-sm font-medium text-ink">
      {t(".title")}
    </h2>
    <div className="grid gap-3 sm:grid-cols-2">
      {LEVERS.map((key) => (
        <Card key={key} href={links[key]} data-lever={key}>
          <span className="block text-sm text-mute">{t(`.${key}.label`)}</span>
          <span className="mt-1 flex flex-wrap items-baseline gap-x-3">
            <span data-value="" className="font-display text-3xl tabular-nums text-ink">
              {key === "retention" && levers[key].value !== null ? percent(levers[key].value) : cockpitNumber(levers[key].value)}
            </span>
            {key === "retention" ? <Points {...levers[key]} /> : <Delta current={levers[key].value} previous={levers[key].previous} />}
          </span>
          <span className="mt-1 block text-xs text-mute">
            {t(`.${key}.note`)}
            {key === "activated" && levers.activated.share !== null && ` · ${shareText(levers.activated.share)}`}
          </span>
        </Card>
      ))}
    </div>
  </section>
)

const shareText = (share: number): string => t(".activated.share", { share: numberWithPrecision(share, { precision: 0 }), nbsp: NBSP })

/** « ↓ −40 pts » */
function Points({ value, previous }: LeverModel) {
  if (value === null || previous === null) return <span className="text-sm font-medium text-ink">{DASH}</span>
  const points = roundHalfUp(value - previous)
  return (
    <span className="text-sm font-medium tabular-nums text-ink">
      {t(".points", { arrow: arrowOf(points), sign: signOf(points), value: Math.abs(points) })}
    </span>
  )
}
