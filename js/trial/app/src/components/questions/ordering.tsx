import { useState } from "react"
import { shown } from "../../lib/answers.ts"
import { Html } from "../html.tsx"
import { Icon } from "../icon.tsx"
import type { FieldProps } from "./shared.ts"

const ARROW =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-ln bg-mist text-ink hover:bg-line disabled:cursor-default disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-brand"

export function Ordering({ question, value, onChange }: FieldProps) {
  const items = shown(question)
  const order = value?.display_order ?? items.map(({ index }) => String(index))
  const [said, setSaid] = useState("")

  function move(from: number, to: number) {
    const next = [...order]
    const [step] = next.splice(from, 1)
    if (step === undefined) return
    next.splice(to, 0, step)
    onChange({ display_order: next })
    setSaid(`Étape déplacée en position ${to + 1}.`)
  }

  return (
    <>
      <p className="text-sm text-mute">Utilise les flèches pour ranger les étapes, de la première à la dernière.</p>
      <ol className="space-y-3" aria-label="Étapes">
        {order.map((index, rank) => (
          <li key={index} className="flex min-h-tap items-center gap-3 rounded-ln border-2 border-line bg-white py-2 pr-2 pl-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-sm font-medium text-on-brand tabular-nums">
              {rank + 1}
            </span>
            <Html
              as="span"
              html={items.find((item) => String(item.index) === index)?.answer.content ?? ""}
              className="min-w-0 flex-1 font-medium text-ink"
            />
            <button
              type="button"
              className={ARROW}
              disabled={rank === 0}
              aria-label={`Monter l'étape ${rank + 1}`}
              onClick={() => move(rank, rank - 1)}
            >
              <Icon name="chevronUp" className="size-4" />
            </button>
            <button
              type="button"
              className={ARROW}
              disabled={rank === order.length - 1}
              aria-label={`Descendre l'étape ${rank + 1}`}
              onClick={() => move(rank, rank + 1)}
            >
              <Icon name="chevronDown" className="size-4" />
            </button>
          </li>
        ))}
      </ol>
      <p className="sr-only" role="status" aria-live="polite">
        {said}
      </p>
    </>
  )
}
