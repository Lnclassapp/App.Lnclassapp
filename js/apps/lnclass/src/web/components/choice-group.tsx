import type { ChangeEvent, ReactNode } from "react"
import { cx } from "#web/lib/cx.ts"
import { useFormField } from "#web/lib/forms.ts"
import { type Choice, FIELD_CHECKBOX, FieldError, RequiredMark } from "./field.tsx"

const OPTION =
  "flex min-h-tap cursor-pointer items-center gap-3 rounded-ln border bg-white px-4 text-sm font-medium " +
  "text-ink transition hover:bg-mist has-checked:border-brand has-checked:bg-brand-soft"
const RADIO =
  "size-5 shrink-0 cursor-pointer accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
const COLUMNS = { 1: null, 2: "sm:grid-cols-2", 3: "sm:grid-cols-3" } as const

type GroupProps = {
  name: string
  label: ReactNode
  choices: readonly Choice[]
  hint?: ReactNode
  required?: boolean
  columns?: keyof typeof COLUMNS
  error?: string | null
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void
}

const sanitize = (value: string | number): string =>
  String(value)
    .replace(/[\s.]/g, "_")
    .replace(/[^-\p{L}\p{N}_]/gu, "")
    .toLowerCase()

/** `ui_radio_group`. */
export function RadioGroup({ name, choices, required = false, onChange, value, ...group }: GroupProps & { value?: string | null }) {
  const field = useFormField(name, group)
  const chosen = value ?? (field.value === null || field.value === undefined ? null : String(field.value))
  return (
    <Group {...group} field={field} required={required}>
      {choices.map(([text, choice]) => (
        <label key={choice} className={optionClass(field.error)}>
          <input
            type="radio"
            className={RADIO}
            required={required}
            {...field.aria}
            id={`${field.id}_${sanitize(choice)}`}
            name={field.name}
            value={choice}
            onChange={onChange}
            {...(value === undefined ? { defaultChecked: chosen === String(choice) } : { checked: chosen === String(choice) })}
          />
          <span>{text}</span>
        </label>
      ))}
    </Group>
  )
}

/** `ui_checkbox_group` : une valeur vide cachée dit « aucune case cochée ». */
export function CheckboxGroup({
  name,
  choices,
  required = false,
  onChange,
  values,
  ...group
}: GroupProps & { values?: readonly string[] }) {
  const field = useFormField(name, group)
  const chosen = (values ?? (Array.isArray(field.value) ? field.value : [])).map(String)
  return (
    <Group {...group} field={field} required={required}>
      <input type="hidden" name={`${field.name}[]`} value="" autoComplete="off" />
      {choices.map(([text, choice]) => (
        <label key={choice} className={optionClass(field.error)}>
          <input
            type="checkbox"
            className={FIELD_CHECKBOX}
            {...field.aria}
            id={`${field.id}_${sanitize(choice)}`}
            name={`${field.name}[]`}
            value={choice}
            onChange={onChange}
            {...(values === undefined ? { defaultChecked: chosen.includes(String(choice)) } : { checked: chosen.includes(String(choice)) })}
          />
          <span>{text}</span>
        </label>
      ))}
    </Group>
  )
}

const optionClass = (error: string | null) => cx(OPTION, error ? "border-error" : "border-line-strong")

type FrameProps = Pick<GroupProps, "label" | "hint" | "columns"> & {
  field: ReturnType<typeof useFormField>
  required: boolean
  children: ReactNode
}

const Group = ({ label, hint, columns = 2, field, required, children }: FrameProps) => (
  <fieldset id={field.id} className="space-y-1.5">
    <legend className="mb-1.5 block text-sm font-medium text-ink">
      {label}
      {required && <RequiredMark />}
    </legend>
    <div className={cx("grid gap-2", COLUMNS[columns])}>{children}</div>
    {hint && (
      <p id={`${field.id}_hint`} className="text-sm text-mute">
        {hint}
      </p>
    )}
    {field.error && <FieldError id={`${field.id}_error`}>{field.error}</FieldError>}
  </fieldset>
)
