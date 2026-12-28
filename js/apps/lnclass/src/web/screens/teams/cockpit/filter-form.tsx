import { FIELD_INPUT, FIELD_VALID } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { SearchForm } from "#web/components/search-form.tsx"
import { cx } from "#web/lib/cx.ts"
import { useHydrated } from "#web/lib/shell-context.tsx"

type FilterFormProps = {
  action: string
  className?: string
  /** Les filtres reportés tels quels ; null est omis. */
  hidden?: Readonly<Record<string, string | null>> | undefined
  id: string
  name: string
  label: string
  apply: string
  value: string
  options: readonly { value: string; label: string }[]
}

/** Un choix qui s'applique dès qu'il change ; le bouton sert sans JavaScript. L'adresse obtenue se partage. */
export function FilterForm({ action, className, hidden = {}, id, name, label, apply, value, options }: FilterFormProps) {
  const isHydrated = useHydrated()
  return (
    <SearchForm action={action} className={className}>
      {Object.entries(hidden).map(([key, kept]) => kept !== null && <input key={key} type="hidden" name={key} value={kept} />)}
      <div className="flex items-end gap-2">
        <div className="w-64 max-w-full space-y-1">
          <label htmlFor={id} className="block text-xs text-mute">
            {label}
          </label>
          <div className="relative">
            <select
              key={value}
              id={id}
              name={name}
              defaultValue={value}
              className={cx(FIELD_INPUT, "min-h-tap appearance-none pr-10", FIELD_VALID)}
            >
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <Icon name="chevron-down" variant="mini" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-mute" />
          </div>
        </div>
        <button
          type="submit"
          hidden={isHydrated}
          className="min-h-tap shrink-0 rounded-ln bg-ink px-5 text-sm font-medium text-white focus-visible:outline-2 focus-visible:outline-brand"
        >
          {apply}
        </button>
      </div>
    </SearchForm>
  )
}
