import { type FormEvent, useEffect, useRef } from "react"
import searches from "#i18n/generated/school_admin/student_searches.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { FIELD_INPUT, FIELD_VALID } from "#web/components/field.tsx"
import { cx } from "#web/lib/cx.ts"
import { useVisit } from "#web/lib/navigation-hooks.ts"

const t = scope(searches, "school_admin.student_searches.form")
export const STUDENT_SEARCH_PATH = "/school-admin/students/search"

export type StudentSearchFormProps = {
  value?: string
  id?: string
  /** L'accueil : champ gris plein, sans bouton visible ; Entrée valide. */
  plain?: boolean
}

/** `school_admin/student_searches/_form` : mène à la page de résultats, à une adresse partageable ; jamais pendant la frappe. */
export function StudentSearchForm({ value = "", id = "student_search", plain = false }: StudentSearchFormProps) {
  const visit = useVisit()
  const input = useRef<HTMLInputElement>(null)
  // Une nouvelle recherche garde le même champ : il reprend la valeur de l'adresse (retour arrière), jamais sous les doigts.
  useEffect(() => {
    if (input.current && input.current !== document.activeElement) input.current.value = value
  }, [value])
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const q = String(new FormData(event.currentTarget).get("q") ?? "")
    void visit(`${STUDENT_SEARCH_PATH}?${new URLSearchParams({ q })}`)
  }
  const field = {
    ref: input,
    type: "search",
    name: "q",
    id: `${id}_q`,
    defaultValue: value,
    autoComplete: "off",
    minLength: 3,
    maxLength: 80,
    "aria-describedby": `${id}_hint`,
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: même rôle que la vue Rails, sans élément de plus
    <form action={STUDENT_SEARCH_PATH} method="get" id={`${id}_form`} role="search" aria-label={t(".label")} onSubmit={search}>
      <label htmlFor={field.id} className={cx("mb-1.5 block text-sm", plain ? "px-4 text-mute" : "font-medium text-ink")}>
        {t(".label")}
      </label>
      {plain ? (
        <>
          <input
            {...field}
            aria-label={t(".home_label")}
            placeholder={t(".home_placeholder")}
            className="block min-h-tap w-full rounded-ln bg-line px-4 text-base text-ink placeholder:text-mute focus-visible:outline-2 focus-visible:outline-brand"
          />
          <p id={`${id}_hint`} className="sr-only">
            {t(".hint")}
          </p>
          <button type="submit" className="sr-only">
            {t(".submit")}
          </button>
        </>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            <input {...field} className={cx(FIELD_INPUT, "min-h-tap", FIELD_VALID)} />
            <p id={`${id}_hint`} className="mt-1.5 text-sm text-mute">
              {t(".hint")}
            </p>
          </div>
          <Button type="submit" variant="secondary" icon="magnifying-glass" data-submits-with={t(".submitting")}>
            {t(".submit")}
          </Button>
        </div>
      )}
    </form>
  )
}
