import { type ChangeEvent, type ComponentProps, type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react"
import components from "#i18n/generated/shared/components.ts"
import { scope } from "#i18n/index.ts"
import { cx } from "#web/lib/cx.ts"
import { useFormField } from "#web/lib/forms.ts"
import { useHydrated } from "#web/lib/shell-context.tsx"
import { Icon } from "./icon.tsx"

const t = scope(components, "components.field")

export const FIELD_INPUT =
  "block w-full rounded-ln border bg-white px-4 text-base text-ink transition placeholder:text-mute " +
  "focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:bg-mist disabled:text-mute"
export const FIELD_VALID = "border-line-strong focus:border-brand focus:ring-brand/20"
export const FIELD_INVALID = "border-error focus:border-error focus:ring-error/20"
export const FIELD_CHECKBOX =
  "size-5 shrink-0 cursor-pointer rounded-sm accent-brand-strong focus-visible:outline-2 " +
  "focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed"
const REVEAL_BUTTON =
  "absolute inset-y-0 right-0 flex w-tap cursor-pointer items-center justify-center rounded-ln " +
  "text-mute transition hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"

/** Un choix comme en Rails : `["Texte", "valeur"]` ; `{ label, choices }` pour un groupe. */
export type Choice = readonly [text: string, value: string | number]
export type ChoiceGroup = { label: string; choices: readonly Choice[] }

export type FieldProps = {
  /** Le nom du champ, sans le préfixe du formulaire. */
  name: string
  label: ReactNode
  as?: "text" | "email" | "password" | "tel" | "number" | "date" | "datetime-local" | "search" | "url" | "textarea" | "select" | "checkbox"
  hint?: ReactNode
  required?: boolean
  /** Pour `as="select"`. */
  choices?: readonly (Choice | ChoiceGroup)[]
  prompt?: string
  /** Pour `as="password"` : le bouton œil. */
  reveal?: boolean
  /** Le champ que l'écran vise à l'ouverture (jamais l'attribut HTML). */
  autofocus?: boolean
  /** Remplace le message trouvé dans les erreurs du formulaire. */
  error?: string | null
} & Omit<
  ComponentProps<"input"> & ComponentProps<"textarea"> & ComponentProps<"select">,
  "name" | "ref" | "autoFocus" | "onChange" | "children"
> & {
    onChange?: (event: ChangeEvent<HTMLInputElement & HTMLTextAreaElement & HTMLSelectElement>) => void
  }

/** Le message d'erreur d'un champ. */
export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="flex items-center gap-1.5 text-sm font-medium text-error">
      <Icon name="exclamation-circle" variant="mini" size="sm" />
      {children}
    </p>
  )
}

export const RequiredMark = () => (
  <span className="text-error" aria-hidden="true">
    {" "}
    *
  </span>
)

/** `ui_field` : libellé, champ, aide et erreur reliés. À poser dans un `ActionForm`. */
export function Field({
  name,
  label,
  as = "text",
  hint,
  required = false,
  choices = [],
  prompt,
  reveal = false,
  autofocus = false,
  error: ownError,
  id,
  className,
  ...input
}: FieldProps) {
  const field = useFormField(name, { id, hint, error: ownError })
  const { error } = field
  const checkbox = as === "checkbox"
  const shape = as === "textarea" ? "min-h-32 py-3" : as === "select" ? "min-h-tap appearance-none pr-10" : "min-h-tap"
  const classes = checkbox
    ? cx(FIELD_CHECKBOX, className)
    : cx(FIELD_INPUT, shape, error ? FIELD_INVALID : FIELD_VALID, reveal && "pr-14", error && "mb-0", className)
  const controlled = "value" in input || "checked" in input
  const initial = field.value === null || field.value === undefined ? "" : String(field.value)
  const common = {
    ...input,
    id: field.id,
    name: field.name,
    required,
    className: classes,
    ...field.aria,
    ...(autofocus && { "data-autofocus": true }),
    ...(!controlled && !checkbox && input.defaultValue === undefined && { defaultValue: initial }),
  }
  const mark = required && <RequiredMark />

  return (
    <div className="space-y-1.5">
      {checkbox ? (
        <div className="flex items-start gap-3">
          <span className="flex min-h-6 items-center">
            <input type="hidden" name={field.name} value="0" autoComplete="off" />
            <input value="1" {...(!controlled && { defaultChecked: ["1", "true"].includes(initial) })} {...common} type="checkbox" />
          </span>
          <label htmlFor={field.id} className="cursor-pointer text-sm font-medium text-ink">
            {label}
            {mark}
          </label>
        </div>
      ) : (
        <>
          {/* Rails enveloppe le libellé et le champ refusés : ils perdent l'écart de la pile. */}
          <label htmlFor={field.id} className={cx("block text-sm font-medium text-ink", error && "mb-0")}>
            {label}
            {mark}
          </label>
          {as === "textarea" ? (
            <textarea {...common} />
          ) : as === "select" ? (
            <div className="relative">
              <select {...common}>
                {/* Comme Rails : sans invite, un choix obligatoire commence par une option vide, quelle que soit la valeur. */}
                {prompt === undefined
                  ? required && !input.multiple && (input.size ?? 1) === 1 && <option value="" label=" " />
                  : initial === "" && <option value="">{prompt}</option>}
                {choices.map((choice) =>
                  "choices" in choice ? (
                    <optgroup key={choice.label} label={choice.label}>
                      <Options choices={choice.choices} />
                    </optgroup>
                  ) : (
                    <Options key={choice[1]} choices={[choice]} />
                  ),
                )}
              </select>
              <Icon
                name="chevron-down"
                variant="mini"
                className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-mute"
              />
            </div>
          ) : reveal ? (
            <RevealInput {...common} />
          ) : (
            <TextInput {...common} type={input.type ?? as} />
          )}
        </>
      )}
      {hint && (
        <p id={`${field.id}_hint`} className="text-sm text-mute">
          {hint}
        </p>
      )}
      {error && <FieldError id={`${field.id}_error`}>{error}</FieldError>}
    </div>
  )
}

const Options = ({ choices }: { choices: readonly Choice[] }) =>
  choices.map(([text, value]) => (
    <option key={value} value={value}>
      {text}
    </option>
  ))

/** Un numéro ou un code secret ne garde que des chiffres, pendant la frappe, le collage ou la dictée. */
export function keepDigits(field: HTMLInputElement): void {
  const max = field.maxLength > 0 ? field.maxLength : Number.POSITIVE_INFINITY
  const value = field.value.replace(/\D/g, "").slice(0, max)
  if (value === field.value) return
  field.value = value
  if (field.type !== "password" && field === document.activeElement) field.setSelectionRange(value.length, value.length)
}

const isDigitsOnly = (type: string | undefined, inputMode: string | undefined) =>
  type === "tel" || (type === "password" && inputMode === "numeric")

function TextInput({ onChange, ...props }: ComponentProps<"input">) {
  const digits = isDigitsOnly(props.type, props.inputMode)
  const change = (event: ChangeEvent<HTMLInputElement>) => {
    if (digits) keepDigits(event.currentTarget)
    onChange?.(event)
  }
  return <input {...props} onChange={change} />
}

/** Le bouton œil : affiche puis masque le code ; masqué de nouveau à l'envoi. */
function RevealInput(props: ComponentProps<"input">) {
  const [revealed, setRevealed] = useState(false)
  const hydrated = useHydrated()
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const form = input.current?.form
    const conceal = () => setRevealed(false)
    form?.addEventListener("submit", conceal)
    return () => form?.removeEventListener("submit", conceal)
  }, [])

  const toggle = (event: MouseEvent) => {
    const field = input.current
    if (!field) return
    const { selectionStart, selectionEnd } = field
    setRevealed(!revealed)
    // Au clavier, le focus reste sur le bouton ; au pointeur, il revient au champ, curseur à sa place.
    if (event.detail === 0) return
    field.focus()
    // Chrome remet le curseur au début après un changement de type.
    requestAnimationFrame(() => field.setSelectionRange(selectionStart, selectionEnd))
  }
  const label = revealed ? t(".reveal.hide") : t(".reveal.show")
  return (
    // La feuille de style de Rails vise ce nom pour cacher l'œil qu'Edge ajoute lui-même.
    <div className="relative" data-controller="password-reveal">
      <TextInput {...props} ref={input} type={revealed ? "text" : "password"} data-secret="" />
      <button
        type="button"
        hidden={!hydrated}
        className={REVEAL_BUTTON}
        aria-controls={props.id}
        aria-pressed={revealed}
        aria-label={label}
        onClick={toggle}
        // Le bouton ne prend pas le focus au pointeur : le clavier du téléphone reste ouvert.
        onMouseDown={(event) => event.preventDefault()}
      >
        <Icon name={revealed ? "eye-slash" : "eye"} />
      </button>
    </div>
  )
}
