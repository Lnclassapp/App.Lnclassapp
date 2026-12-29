import { createElement as h } from "react"
import { FIELD_INPUT, FIELD_INVALID, FIELD_VALID } from "#web/components/field.tsx"
import { cx } from "#web/lib/cx.ts"
import { useForm } from "#web/lib/forms.ts"

type TextCorrectionFieldProps = {
  name: string
  id: string
  label: string
  value: string
  /** La clé de ce champ dans les erreurs du serveur ; absente, l'erreur se lit ailleurs (en tête de la question). */
  errorKey?: string
  /** Un champ d'une ligne au lieu d'une zone de texte. */
  singleLine?: boolean
  maxLength?: number
  rows?: number
}

/** Un champ des fenêtres « Modifier le texte » ; après un refus, la saisie reste. */
export function TextCorrectionField({
  name,
  id,
  label,
  value,
  errorKey,
  singleLine = false,
  maxLength,
  rows = 3,
}: TextCorrectionFieldProps) {
  const { errors } = useForm()
  const error = errorKey === undefined ? undefined : errors[errorKey]?.[0]
  const errorId = `${id}_error`
  const control = {
    id,
    name,
    maxLength,
    defaultValue: value,
    className: cx(FIELD_INPUT, singleLine ? "min-h-tap" : "py-3", error ? FIELD_INVALID : FIELD_VALID),
    "aria-invalid": error ? (true as const) : undefined,
    "aria-describedby": error ? errorId : undefined,
  }
  return h(
    "div",
    { className: "space-y-1.5" },
    h("label", { htmlFor: id, className: "block text-sm font-medium text-ink" }, label),
    singleLine ? h("input", { ...control, type: "text", autoComplete: "off" }) : h("textarea", { ...control, rows }),
    error && h("p", { id: errorId, className: "text-sm font-medium text-error" }, error),
  )
}
