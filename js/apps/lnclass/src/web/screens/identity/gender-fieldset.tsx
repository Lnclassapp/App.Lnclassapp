import type { ReactNode } from "react"
import common from "#i18n/generated/shared/common.ts"
import { scope } from "#i18n/index.ts"
import { FieldError, RequiredMark } from "#web/components/field.tsx"
import { useFormField } from "#web/lib/forms.ts"

const t = scope(common, "genders")
const GENDERS = ["male", "female"] as const

/** Le genre, dans un `ActionForm` : deux boutons radio, aucun choisi d'avance. */
export function GenderFieldset({ legend }: { legend: ReactNode }) {
  const field = useFormField("gender")
  const errorId = `${field.id}_error`
  return (
    <fieldset className="space-y-1.5" aria-describedby={field.error ? errorId : undefined}>
      <legend className="mb-1.5 block text-sm font-medium text-ink">
        {legend}
        <RequiredMark />
      </legend>
      <div className="grid grid-cols-2 gap-3">
        {GENDERS.map((gender) => (
          <label
            key={gender}
            className="flex min-h-tap cursor-pointer items-center gap-3 rounded-ln border border-line bg-white px-4 transition has-checked:border-brand has-checked:bg-brand-soft"
          >
            <input
              type="radio"
              id={`${field.id}_${gender}`}
              name={field.name}
              value={gender}
              required
              className="size-5 shrink-0 accent-brand"
              aria-invalid={field.aria["aria-invalid"]}
            />
            <span className="text-sm font-medium text-ink">{t(`.${gender}`)}</span>
          </label>
        ))}
      </div>
      {field.error && <FieldError id={errorId}>{field.error}</FieldError>}
    </fieldset>
  )
}
