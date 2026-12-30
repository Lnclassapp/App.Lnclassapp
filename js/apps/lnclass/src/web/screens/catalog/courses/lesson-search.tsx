import { type RefObject, useEffect, useRef } from "react"
import type { LessonFilters } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { Field } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { SearchButton, SearchForm } from "#web/components/search-form.tsx"
import { cx } from "#web/lib/cx.ts"
import { useHydrated } from "#web/lib/shell-context.tsx"

const t = scope(courses, "catalog.courses")
const FIELD = "block min-h-tap w-full py-3 pr-4 pl-12 text-base text-ink placeholder:text-mute focus:outline-2 focus:outline-brand"
const LOOKS = {
  /** Le champ gris plein des écrans intérieurs. */
  plain: "rounded-ln border-0 bg-line",
  rounded: "rounded-full border border-line bg-white shadow-card focus:border-brand",
  card: "rounded-card border border-line bg-white focus:border-brand",
}

/** Les champs suivent l'adresse (« Tout voir », Retour), sauf celui où l'on écrit : la frappe garde son curseur. */
function useFollowedFields(filters: LessonFilters): RefObject<HTMLFormElement | null> {
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    const values = new Map(Object.entries(filters))
    for (const field of form.current?.elements ?? []) {
      const isShown = field instanceof HTMLSelectElement || (field instanceof HTMLInputElement && field.type === "search")
      if (isShown && field !== document.activeElement) field.value = values.get(field.name) ?? ""
    }
  }, [filters])
  return form
}

type LessonSearchProps = {
  id?: string
  fieldId?: string
  filters: LessonFilters
  /** Les filtres gardés par la recherche, sans champ à l'écran. */
  kept?: LessonFilters
  /** Le nom lu du formulaire. */
  label: string
  /** Le nom du champ, écrit dedans. */
  placeholder: string
  look: keyof typeof LOOKS
  className?: string
}

/** Un seul champ, cherché pendant la frappe ; « Filtrer » sert sans JavaScript. */
export function LessonSearch({
  id = "courses-filters",
  fieldId = "q",
  filters,
  kept = {},
  label,
  placeholder,
  look,
  className,
}: LessonSearchProps) {
  const form = useFollowedFields(filters)
  return (
    <SearchForm ref={form} action="/courses" id={id} role="search" aria-label={label} className={cx("flex items-center gap-3", className)}>
      {Object.entries(kept).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="relative min-w-0 flex-1">
        <label htmlFor={fieldId} className="sr-only">
          {placeholder}
        </label>
        <Icon name="magnifying-glass" className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-mute" />
        <input
          type="search"
          name="q"
          id={fieldId}
          defaultValue={filters.q ?? ""}
          placeholder={placeholder}
          autoComplete="off"
          className={cx(FIELD, LOOKS[look])}
        />
      </div>
      <SearchButton icon="funnel">{t(".index.filters.submit")}</SearchButton>
    </SearchForm>
  )
}

type StaffFiltersProps = { filters: LessonFilters; options: Record<"levels" | "series" | "materials", { slug: string; name: string }[]> }

/** La recherche et les trois listes de l'équipe et de la direction. */
export function StaffFilters({ filters, options }: StaffFiltersProps) {
  const form = useFollowedFields(filters)
  const hydrated = useHydrated()
  const selects = [
    ["level", t(".index.filters.level"), t(".index.filters.all_levels"), options.levels],
    ["series", t(".index.filters.series"), t(".index.filters.all_series"), options.series],
    ["material", t(".index.filters.material"), t(".index.filters.all_materials"), options.materials],
  ] as const
  return (
    <SearchForm
      ref={form}
      action="/courses"
      id="courses-filters"
      role="search"
      aria-label={t(".index.filters.label")}
      className="mb-6 grid items-end gap-3 rounded-card border border-line bg-white p-3 shadow-card sm:grid-cols-2 sm:p-4 lg:grid-cols-4"
    >
      <div className="sm:col-span-2 lg:col-span-4">
        <Field name="q" id="q" as="search" label={t(".index.filters.search")} defaultValue={filters.q ?? ""} autoComplete="off" />
      </div>
      {selects.map(([name, label, all, choices]) => (
        <Field
          key={name}
          name={name}
          id={`filter_${name}`}
          as="select"
          label={label}
          choices={[[all, ""], ...choices.map((choice) => [choice.name, choice.slug] as const)]}
          defaultValue={filters[name] ?? ""}
        />
      ))}
      <div className="flex flex-wrap gap-3 sm:col-span-2 lg:col-span-1 lg:justify-end" hidden={hydrated}>
        <SearchButton icon="funnel">{t(".index.filters.submit")}</SearchButton>
      </div>
    </SearchForm>
  )
}
