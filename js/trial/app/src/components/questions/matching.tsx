import { useState } from "react"
import { byPosition, shown } from "../../lib/answers.ts"
import { toPlain } from "../../lib/rich-text.ts"
import { Html } from "../html.tsx"
import { type FieldProps, FOCUS } from "./shared.ts"

const CARD = `flex min-h-tap w-full cursor-pointer items-center gap-2 rounded-ln border-2 border-line bg-white px-2 py-3 text-left font-medium text-balance text-ink transition hover:bg-mist aria-pressed:border-brand-strong aria-pressed:bg-brand-soft ${FOCUS}`

function Badge({ pair }: { pair: number }) {
  return pair < 0 ? null : (
    <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-xs font-medium text-on-brand">
      {pair + 1}
    </span>
  )
}

/** Toucher à gauche puis à droite relie ; toucher une paire la défait. Chaque élément de gauche garde le rang d'affichage choisi à droite. */
export function Matching({ question, value, onChange }: FieldProps) {
  const lefts = byPosition(question)
  const rights = shown(question)
  const links = lefts.map((_, left) => value?.display_order?.[left] ?? "")
  const [active, setActive] = useState<number | null>(null)

  function pickLeft(left: number) {
    if (links[left] === "") return setActive(active === left ? null : left)
    onChange({ display_order: links.with(left, "") })
    setActive(null)
  }

  function pickRight(right: string) {
    const free = links.map((link) => (link === right ? "" : link))
    onChange({ display_order: active === null ? free : free.with(active, right) })
    setActive(null)
  }

  return (
    <>
      <p className="text-sm text-mute">Touche un élément à gauche, puis celui qui va avec à droite.</p>
      <div className="grid grid-cols-2 gap-3">
        <ul className="space-y-3" aria-label="À relier">
          {lefts.map((prompt, left) => {
            const linked = rights.find((right) => String(right.index) === links[left])
            return (
              <li key={prompt.position}>
                <button
                  type="button"
                  className={CARD}
                  aria-pressed={active === left || linked !== undefined}
                  onClick={() => pickLeft(left)}
                >
                  <Badge pair={linked ? left : -1} />
                  <Html as="span" html={prompt.content} className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden" />
                  {linked && <span className="sr-only">, relié à {toPlain(linked.answer.match_content ?? "")}</span>}
                </button>
              </li>
            )
          })}
        </ul>
        <ul className="space-y-3" aria-label="Réponses">
          {rights.map(({ index, answer }) => {
            const pair = links.indexOf(String(index))
            return (
              <li key={index}>
                <button type="button" className={CARD} aria-pressed={pair >= 0} onClick={() => pickRight(String(index))}>
                  <Badge pair={pair} />
                  <Html as="span" html={answer.match_content ?? ""} className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden" />
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </>
  )
}
