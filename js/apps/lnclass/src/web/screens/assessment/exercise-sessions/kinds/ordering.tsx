import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope } from "#i18n/index.ts"
import { FIELD_INPUT, FIELD_VALID } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { MathText } from "#web/components/rich-html.tsx"
import { cx } from "#web/lib/cx.ts"
import { useHydrated } from "#web/lib/shell-context.tsx"
import { useOrdering } from "../../use-ordering.ts"
import type { KindProps } from "./props.ts"

const t = scope(messages, "assessment.exercise_sessions.kinds.ordering")
const DIRECTIONS = ["up", "down"] as const
// Une seule liste changée doublerait une étape : comme en Rails, l'ordre affiché l'emporte.
const keepOrder = () => {}

/**
 * Remettre dans l'ordre avec des flèches ; l'ordre de départ est déjà une réponse. Les listes portent l'envoi (et servent sans
 * JavaScript) : pour chaque rang, l'indice d'affichage de l'étape.
 */
export function Ordering({ question: { items }, name, number, values = {} }: KindProps) {
  const isReady = useHydrated()
  const { root, list, order, move, movedTo } = useOrdering(
    items.map(({ index }) => index),
    values.display_order ?? [],
  )
  const contents = new Map(items.map(({ index, content }) => [index, content]))
  return (
    <>
      <p className="text-sm text-mute">{t(".hint")}</p>
      <div ref={root}>
        <ol hidden={!isReady} ref={list} className="space-y-3" aria-label={t(".steps")}>
          {order.map((step, rank) => (
            <li
              key={step}
              data-index={step}
              className="flex min-h-tap items-center gap-3 rounded-ln border-2 border-line bg-white py-2 pr-2 pl-3"
            >
              <span
                data-rank=""
                className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-sm font-medium text-on-brand tabular-nums"
              >
                {rank + 1}
              </span>
              <MathText text={contents.get(step) ?? ""} className="min-w-0 flex-1 font-medium text-ink" />
              {DIRECTIONS.map((direction) => (
                <button
                  key={direction}
                  type="button"
                  data-direction={direction}
                  disabled={rank === (direction === "up" ? 0 : order.length - 1)}
                  onClick={() => move(rank, direction)}
                  aria-label={t(`.${direction}`, { n: rank + 1 })}
                  className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-ln bg-mist text-ink hover:bg-line disabled:cursor-default disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-brand"
                >
                  <Icon name={direction === "up" ? "chevron-up" : "chevron-down"} size="sm" />
                </button>
              ))}
            </li>
          ))}
        </ol>
        <p className="sr-only" role="status" aria-live="polite">
          {movedTo !== null && t(".moved", { n: movedTo })}
        </p>
        <div hidden={isReady} className="space-y-2">
          {order.map((step, rank) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: une liste par rang, pas par étape
            <div key={rank} className="flex items-center gap-3">
              <label htmlFor={`q${number}-display_order_${rank}`} className="w-24 shrink-0 text-sm font-medium text-ink">
                {t(".rank", { n: rank + 1 })}
              </label>
              <select
                name={`${name}[display_order][]`}
                id={`q${number}-display_order_${rank}`}
                value={step}
                onChange={keepOrder}
                className={cx(FIELD_INPUT, "min-h-tap min-w-0 flex-1", FIELD_VALID)}
              >
                {items.map(({ index, content }) => (
                  <option key={index} value={index}>
                    {content}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
