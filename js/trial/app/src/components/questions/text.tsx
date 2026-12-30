import { useState } from "react"
import { isMultiBlank } from "../../lib/answers.ts"
import { isNumber, toggleSign } from "../../lib/number-input.ts"
import { HtmlWithSlots } from "../html.tsx"
import { Icon } from "../icon.tsx"
import { type FieldProps, FOCUS, SENTENCE, SHORT_MAX, WRITTEN_MAX } from "./shared.ts"

const PLAIN = { autoComplete: "off", autoCapitalize: "off", autoCorrect: "off", spellCheck: false, maxLength: SHORT_MAX } as const
const BLANK =
  "mx-1 my-1 inline-block w-28 max-w-full rounded-t-ln border-0 border-b-2 border-brand-strong bg-brand-soft px-3 py-1 text-center font-medium text-ink field-sizing-content min-w-28 focus:outline-2 focus:outline-offset-2 focus:outline-brand"

function useBlanks({ question, value, onChange }: FieldProps) {
  const several = isMultiBlank(question)
  return {
    several,
    read: (blank: number) => (several ? value?.blanks?.[String(blank)] : value?.response_text) ?? "",
    write: (blank: number, text: string) =>
      onChange(several ? { blanks: { ...value?.blanks, [String(blank)]: text } } : { response_text: text }),
  }
}

export function FillBlank(props: FieldProps) {
  const { read, write } = useBlanks(props)
  return (
    <HtmlWithSlots
      html={props.question.content}
      className={SENTENCE}
      renderSlot={(blank) => (
        <input
          {...PLAIN}
          type="text"
          aria-label={`Case ${blank + 1} de la question ${props.number}`}
          value={read(blank)}
          onChange={(event) => write(blank, event.target.value)}
          className={BLANK}
        />
      )}
    />
  )
}

export function Numeric(props: FieldProps) {
  const { question, number } = props
  const { several, read, write } = useBlanks(props)
  const [left, setLeft] = useState(false)
  const unit = question.unit && <span className="font-display text-lg font-medium text-ink">{question.unit}</span>

  if (several)
    return (
      <HtmlWithSlots
        html={question.content}
        className="text-lg leading-loose text-ink"
        renderSlot={(blank) => (
          <span className="mx-1 my-1 inline-flex max-w-full items-center gap-2">
            <input
              {...PLAIN}
              type="text"
              inputMode="decimal"
              aria-label={`Case ${blank + 1} de la question ${number}${question.unit ? `, en ${question.unit}` : ""}`}
              value={read(blank)}
              onChange={(event) => write(blank, event.target.value)}
              className="h-12 w-24 max-w-full rounded-ln border-2 border-line bg-white px-3 text-xl text-ink tabular-nums focus:border-brand-strong focus:outline-none"
            />
            {unit}
          </span>
        )}
      />
    )

  const text = read(0)
  const unreadable = left && text.trim() !== "" && !isNumber(text)
  const id = `q${number}-number`
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-xs font-medium tracking-wide text-mute uppercase">
        Ta réponse
      </label>
      <div className="flex items-stretch gap-3">
        <button
          type="button"
          aria-label="Changer le signe"
          onClick={() => write(0, toggleSign(text))}
          className={`grid size-16 shrink-0 cursor-pointer place-items-center rounded-ln border-2 border-line bg-white text-2xl font-medium text-ink hover:bg-mist ${FOCUS}`}
        >
          ±
        </button>
        <input
          {...PLAIN}
          id={id}
          type="text"
          inputMode="decimal"
          value={text}
          aria-invalid={unreadable}
          aria-describedby={`${id}-hint`}
          onChange={(event) => write(0, event.target.value)}
          onFocus={() => setLeft(false)}
          onBlur={() => setLeft(true)}
          className="h-16 min-w-0 flex-1 rounded-ln border-2 border-line bg-white px-4 text-3xl font-medium text-ink tabular-nums focus:border-brand-strong focus:outline-none"
        />
        <span className="flex shrink-0 items-center">{unit}</span>
      </div>
      <p id={`${id}-hint`} className={`text-sm ${unreadable ? "font-medium text-error" : "text-mute"}`}>
        {unreadable ? "Écris seulement le nombre, par exemple 8 ou -3,5." : "± pour un nombre négatif ; virgule pour les décimales."}
      </p>
    </div>
  )
}

const french = new Intl.NumberFormat("fr-FR")

export function Written({ number, value, onChange }: FieldProps) {
  const text = value?.response_text ?? ""
  return (
    <div className="space-y-2">
      <textarea
        aria-label={`Ta réponse à la question ${number}`}
        rows={6}
        maxLength={WRITTEN_MAX}
        value={text}
        onChange={(event) => onChange({ response_text: event.target.value })}
        className="block min-h-tap w-full rounded-ln border border-line-strong bg-white px-4 py-3 text-base text-ink focus:border-brand focus:ring-4 focus:ring-brand/20 focus:outline-none"
      />
      <p className="text-sm text-mute tabular-nums">
        {french.format(text.length)} / {french.format(WRITTEN_MAX)}
      </p>
    </div>
  )
}

export function Notebook() {
  return (
    <p className="flex items-center gap-1.5 text-sm text-mute">
      <Icon name="pencil" className="size-4" />À faire sur ton cahier
    </p>
  )
}
