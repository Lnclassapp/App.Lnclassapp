import type { CockpitSummaryModel } from "#contracts/teams/dashboards.ts"
import cockpit from "#i18n/generated/teams/cockpit/cockpit.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { cockpitNumber, cockpitSourceLabel } from "../../cockpit-helper.ts"

const t = scope(cockpit, "teams.cockpit.cockpit.acquisition")
const SHOWN = 3

type Sources = CockpitSummaryModel["sources"]

/** Trois sources, du plus fréquent, puis « Voir plus (n) » sans JavaScript. */
export function Acquisition({ sources }: { sources: Sources }) {
  const rest = sources.slice(SHOWN)
  return (
    <Card title={t(".title")} subtitle={t(".note")} data-acquisition="true">
      {sources.length === 0 ? (
        <p className="text-sm text-mute">{t(".empty")}</p>
      ) : (
        <ul data-top="" className="divide-y divide-line">
          <Rows sources={sources.slice(0, SHOWN)} />
        </ul>
      )}
      {rest.length > 0 && (
        <details className="mt-2">
          <summary className="inline-flex min-h-tap cursor-pointer items-center text-sm font-medium text-brand-strong underline focus-visible:outline-2 focus-visible:outline-brand">
            {t(".more", { count: rest.length })}
          </summary>
          <ul className="divide-y divide-line">
            <Rows sources={rest} />
          </ul>
        </details>
      )}
    </Card>
  )
}

const Rows = ({ sources }: { sources: Sources }) =>
  sources.map(({ source, count }) => (
    <li key={source} className="flex items-center justify-between gap-3 py-2 text-sm text-ink">
      <span>{cockpitSourceLabel(source)}</span>
      <span className="tabular-nums">{cockpitNumber(count)}</span>
    </li>
  ))
