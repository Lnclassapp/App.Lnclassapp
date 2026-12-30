import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope } from "#i18n/index.ts"
import { FIELD_INPUT, FIELD_VALID } from "#web/components/field.tsx"
import { MathText } from "#web/components/rich-html.tsx"
import { cx } from "#web/lib/cx.ts"
import { plainMarkup } from "#web/lib/editor-markup.ts"
import { useHydrated } from "#web/lib/shell-context.tsx"
import { useMatching } from "../../use-matching.ts"
import type { KindProps } from "./props.ts"

const t = scope(messages, "assessment.exercise_sessions.kinds.matching")
const BUTTON =
  "flex min-h-tap w-full cursor-pointer items-center gap-2 rounded-ln border-2 border-line bg-white px-3 py-3 text-left font-medium " +
  "text-ink transition hover:bg-mist aria-pressed:border-brand-strong aria-pressed:bg-brand-soft focus-visible:outline-2 " +
  "focus-visible:outline-offset-2 focus-visible:outline-brand"
const CONTENT = "min-w-0 flex-1 overflow-x-auto overflow-y-hidden"

const PairNumber = ({ left }: { left: number | null }) => (
  <span
    data-pair=""
    hidden={left === null}
    className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-xs font-medium text-on-brand"
    aria-hidden="true"
  >
    {left !== null && left + 1}
  </span>
)

/**
 * Relier : toucher un élément à gauche, puis un à droite ; une paire porte le même numéro. Les listes portent l'envoi (et servent sans
 * JavaScript) : pour chaque élément de gauche, l'indice d'affichage choisi à droite.
 */
export function Matching({ question: { prompts, items }, name, number, values = {} }: KindProps) {
  const isReady = useHydrated()
  const { root, pairs, active, leftOf, pickLeft, pickRight, choose } = useMatching(
    items.map(({ index }) => index),
    values.display_order ?? [],
  )
  return (
    <>
      <p className="text-sm text-mute">{t(".hint")}</p>
      <div ref={root}>
        <div hidden={!isReady} className="grid grid-cols-2 gap-3">
          <ul className="space-y-3" aria-label={t(".left")}>
            {prompts.map((prompt, left) => {
              const right = items.find(({ index }) => index === pairs.get(left))
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: la gauche garde l'ordre des positions
                <li key={left}>
                  <button
                    type="button"
                    aria-pressed={left === active || right !== undefined}
                    data-side="left"
                    onClick={() => pickLeft(left)}
                    className={BUTTON}
                  >
                    <PairNumber left={right ? left : null} />
                    <MathText text={prompt} className={CONTENT} />
                    <span data-linked="" className="sr-only">
                      {right && t(".linked", { x: right.content })}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <ul className="space-y-3" aria-label={t(".right")}>
            {items.map(({ index, content }) => {
              const left = leftOf(index)
              return (
                <li key={index}>
                  <button type="button" aria-pressed={left !== null} data-side="right" onClick={() => pickRight(index)} className={BUTTON}>
                    <PairNumber left={left} />
                    <MathText text={content} className={CONTENT} />
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
        <div hidden={isReady} className="space-y-2">
          {prompts.map((prompt, left) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: la gauche garde l'ordre des positions
            <div key={left} className="space-y-1">
              <label htmlFor={`q${number}-display_order_${left}`} className="block text-sm font-medium text-ink">
                <MathText text={prompt} />
              </label>
              <select
                name={`${name}[display_order][]`}
                id={`q${number}-display_order_${left}`}
                value={pairs.get(left) ?? ""}
                onChange={(event) => choose(left, event.currentTarget.value)}
                className={cx(FIELD_INPUT, "min-h-tap w-full", FIELD_VALID)}
              >
                <option value="">{t(".choose")}</option>
                {items.map(({ index, content }) => (
                  <option key={index} value={index}>
                    {plainMarkup(content)}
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
