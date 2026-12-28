import type { CockpitSummaryModel } from "#contracts/teams/dashboards.ts"
import cockpit from "#i18n/generated/teams/cockpit/cockpit.ts"
import { roundHalfUp, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { NBSP, oneDecimal } from "../../cockpit-helper.ts"
import type { LeverLinks } from "./levers.tsx"

const t = scope(cockpit, "teams.cockpit.cockpit.moved")
const tLever = scope(cockpit, "teams.cockpit.cockpit.levers")

type Movement = CockpitSummaryModel["movements"][number]

/** Rien si aucun levier ne dépasse ±10 % ; un taux se dit en points, un compte en pour cent. */
export function Moved({ movements, links }: { movements: readonly Movement[]; links: LeverLinks }) {
  if (movements.length === 0) return null
  return (
    <section data-moved="" aria-labelledby="moved_title">
      <h2 id="moved_title" className="mb-2 text-sm font-medium text-ink">
        {t(".title")}
      </h2>
      <ul className="divide-y divide-line rounded-card border border-line bg-white">
        {movements.map((move) => (
          <li key={move.key} className="flex items-center justify-between gap-3 px-5 py-3">
            <span className="text-sm text-ink">
              <span aria-hidden="true">{move.direction === "up" ? "↑" : "↓"}</span> {movementText(move)}
            </span>
            <A
              href={links[move.key]}
              className="inline-flex min-h-tap min-w-tap shrink-0 items-center justify-center text-sm font-medium text-brand-strong underline focus-visible:outline-2 focus-visible:outline-brand"
            >
              {t(".see")}
            </A>
          </li>
        ))}
      </ul>
    </section>
  )
}

function movementText({ key, direction, change, points }: Movement): string {
  const lever = tLever(`.${key}.label`)
  if (points !== null) return t(`.${direction}_points`, { lever, value: roundHalfUp(Math.abs(points)) })
  return t(`.${direction}`, { lever, value: oneDecimal(Math.abs(change)), nbsp: NBSP })
}
