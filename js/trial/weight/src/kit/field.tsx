import { t } from "@texts"
import { type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, useEffect, useId, useRef, useState } from "react"
import { cx, FOCUS } from "../lib.tsx"
import { Icon } from "./icon.tsx"

const INPUT =
  "block w-full rounded-ln border bg-white px-4 text-base text-ink transition placeholder:text-mute focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:bg-mist disabled:text-mute"
const VALID = "border-line-strong focus:border-brand focus:ring-brand/20"
const INVALID = "border-error focus:border-error focus:ring-error/20"
const CHECKBOX = `size-5 shrink-0 cursor-pointer rounded-sm accent-brand-strong focus-visible:outline-offset-2 disabled:cursor-not-allowed ${FOCUS}`

type Around = { label: string; hint?: string | undefined; error?: string | undefined; required?: boolean }
export type Choice = readonly [text: string, value: string]
type Controls =
  | ({ as?: "text" | "email" | "tel" | "number" | "date" | "search" | "url" | "checkbox" } & InputHTMLAttributes<HTMLInputElement>)
  | ({ as: "password"; reveal?: boolean } & InputHTMLAttributes<HTMLInputElement>)
  | ({ as: "select"; choices: readonly Choice[]; prompt?: string } & SelectHTMLAttributes<HTMLSelectElement>)
  | ({ as: "textarea" } & TextareaHTMLAttributes<HTMLTextAreaElement>)

const describedBy = (id: string, { hint, error }: Pick<Around, "hint" | "error">) =>
  cx(hint && `${id}_hint`, error && `${id}_error`) || undefined

const Required = () => (
  <span className="text-error" aria-hidden="true">
    {" "}
    *
  </span>
)

function Notes({ id, hint, error }: { id: string; hint?: string | undefined; error?: string | undefined }) {
  return (
    <>
      {hint && (
        <p id={`${id}_hint`} className="text-sm text-mute">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}_error`} className="flex items-center gap-1.5 text-sm font-medium text-error">
          <Icon name="invalid" size="sm" />
          {error}
        </p>
      )}
    </>
  )
}

export function Field({ label, hint, error, ...control }: Around & Controls) {
  const made = useId()
  const id = control.id ?? made
  const shared = { id, "aria-invalid": error ? (true as const) : undefined, "aria-describedby": describedBy(id, { hint, error }) }
  const look = cx(INPUT, error ? INVALID : VALID, control.className)
  const checkbox = control.as === "checkbox"
  const title = (
    <label htmlFor={id} className={checkbox ? "cursor-pointer text-sm font-medium text-ink" : "block text-sm font-medium text-ink"}>
      {label}
      {control.required && <Required />}
    </label>
  )

  function draw() {
    if (control.as === "select") {
      const { as: _as, choices, prompt, ...rest } = control
      return (
        <div className="relative">
          <select {...rest} {...shared} className={cx(look, "min-h-tap appearance-none pr-10")}>
            {prompt && <option value="">{prompt}</option>}
            {choices.map(([text, value]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
          <Icon name="chevronDown" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-mute" />
        </div>
      )
    }
    if (control.as === "textarea") {
      const { as: _as, ...rest } = control
      return <textarea {...rest} {...shared} className={cx(look, "min-h-32 py-3")} />
    }
    if (control.as === "password") {
      const { as: _as, reveal, ...rest } = control
      if (reveal) return <RevealInput {...rest} {...shared} className={cx(look, "min-h-tap pr-14")} />
      return <input {...rest} {...shared} type="password" className={cx(look, "min-h-tap")} />
    }
    const { as = "text", ...rest } = control
    return <input {...rest} {...shared} type={as} className={checkbox ? cx(CHECKBOX, control.className) : cx(look, "min-h-tap")} />
  }

  return (
    <div className="space-y-1.5">
      {checkbox ? (
        <div className="flex items-start gap-3">
          <span className="flex min-h-6 items-center">{draw()}</span>
          {title}
        </div>
      ) : (
        <>
          {title}
          {draw()}
        </>
      )}
      <Notes id={id} hint={hint} error={error} />
    </div>
  )
}

/** Le bouton œil d'un code : il se remasque avant l'envoi, et le clavier du téléphone reste ouvert. */
function RevealInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const input = useRef<HTMLInputElement>(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const form = input.current?.form
    const conceal = () => setShown(false)
    form?.addEventListener("submit", conceal)
    return () => form?.removeEventListener("submit", conceal)
  }, [])

  function toggle(byPointer: boolean) {
    const field = input.current
    const caret = [field?.selectionStart ?? null, field?.selectionEnd ?? null] as const
    setShown(!shown)
    if (!field || !byPointer) return
    // Chrome remet le curseur au début après un changement de type, un peu plus tard.
    requestAnimationFrame(() => {
      field.focus()
      field.setSelectionRange(...caret)
    })
  }

  return (
    <div className="relative">
      <input {...props} ref={input} type={shown ? "text" : "password"} />
      <button
        type="button"
        aria-controls={props.id}
        aria-pressed={shown}
        aria-label={t(shown ? "components.field.reveal.hide" : "components.field.reveal.show")}
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => toggle(event.detail !== 0)}
        className={`absolute inset-y-0 right-0 flex w-tap cursor-pointer items-center justify-center rounded-ln text-mute transition hover:text-ink focus-visible:-outline-offset-2 ${FOCUS}`}
      >
        <Icon name={shown ? "eyeSlash" : "eye"} />
      </button>
    </div>
  )
}

const OPTION =
  "flex min-h-tap cursor-pointer items-center gap-3 rounded-ln border bg-white px-4 text-sm font-medium text-ink transition hover:bg-mist has-checked:border-brand has-checked:bg-brand-soft"
const COLUMNS = { 1: "", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3" }

type GroupProps = Around & { name: string; choices: readonly Choice[]; columns?: keyof typeof COLUMNS }

function ChoiceGroup({ kind, label, hint, error, required, choices, columns = 2, isChecked, onPick, name }: GroupKind & GroupProps) {
  const id = useId()
  return (
    <fieldset id={id} className="space-y-1.5">
      <legend className="mb-1.5 block text-sm font-medium text-ink">
        {label}
        {required && <Required />}
      </legend>
      <div className={cx("grid gap-2", COLUMNS[columns])}>
        {choices.map(([text, value]) => (
          <label key={value} className={cx(OPTION, error ? "border-error" : "border-line-strong")}>
            <input
              type={kind}
              name={name}
              value={value}
              checked={isChecked(value)}
              // Exiger chaque case obligerait à toutes les cocher : l'étoile suffit, le serveur refuse un groupe vide.
              required={kind === "radio" && required}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy(id, { hint, error })}
              onChange={(event) => onPick(value, event.target.checked)}
              className={CHECKBOX}
            />
            <span>{text}</span>
          </label>
        ))}
      </div>
      <Notes id={id} hint={hint} error={error} />
    </fieldset>
  )
}
type GroupKind = { kind: "radio" | "checkbox"; isChecked: (value: string) => boolean; onPick: (value: string, checked: boolean) => void }

export function RadioGroup({ value, onChange, ...group }: GroupProps & { value: string | null; onChange: (value: string) => void }) {
  return <ChoiceGroup {...group} kind="radio" isChecked={(one) => one === value} onPick={onChange} />
}

export function CheckboxGroup({ values, onChange, ...group }: GroupProps & { values: string[]; onChange: (values: string[]) => void }) {
  const pick = (value: string, checked: boolean) => onChange(checked ? [...values, value] : values.filter((one) => one !== value))
  return <ChoiceGroup {...group} kind="checkbox" isChecked={(one) => values.includes(one)} onPick={pick} />
}
