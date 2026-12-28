import { expectedCount, shown } from "../../lib/answers.ts"
import { Html } from "../html.tsx"
import { type FieldProps, FOCUS, letter } from "./shared.ts"

export function Choice({ question, number, value, onChange }: FieldProps) {
  const expected = expectedCount(question)
  const several = expected > 1
  const picked = value?.display_order ?? []

  function toggle(index: string, checked: boolean) {
    if (!several) return onChange({ display_order: [index] })
    onChange({ display_order: checked ? [...picked, index] : picked.filter((other) => other !== index) })
  }

  return (
    <>
      {several && <p className="text-sm text-mute">Coche {expected} propositions.</p>}
      <div className="space-y-3">
        {shown(question).map(({ index, answer }) => (
          <label
            key={index}
            className="flex min-h-tap cursor-pointer items-center gap-3 rounded-ln border-2 border-line bg-white px-4 py-3 transition hover:bg-mist has-checked:border-brand-strong has-checked:bg-brand-soft"
          >
            <span className="relative grid shrink-0 place-items-center">
              <input
                type={several ? "checkbox" : "radio"}
                name={`q${number}`}
                checked={picked.includes(String(index))}
                onChange={(event) => toggle(String(index), event.target.checked)}
                className={`peer size-8 cursor-pointer appearance-none border border-line bg-paper checked:border-brand checked:bg-brand ${several ? "rounded-sm" : "rounded-full"} ${FOCUS}`}
              />
              <span aria-hidden="true" className="pointer-events-none absolute text-sm font-medium text-ink peer-checked:text-white">
                {letter(index)}
              </span>
            </span>
            <Html as="span" html={answer.content} className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden font-medium text-ink" />
          </label>
        ))}
      </div>
    </>
  )
}
