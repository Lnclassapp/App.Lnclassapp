import type { SchoolScope } from "#contracts/school/school-searches.ts"
import studentRegistrations from "#i18n/generated/classroom/student_registrations.ts"
import { scope as translations } from "#i18n/index.ts"
import type { ClassPickerState } from "../../classroom/use-class-picker.ts"
import { PickerList } from "../picker-list.tsx"

const t = translations(studentRegistrations, "classroom.student_registrations.class_picker")

/** L'établissement coché dans le formulaire de ce bouton radio. */
function checkedSchool({ form }: HTMLInputElement, scope: SchoolScope): string | null {
  const school = form && new FormData(form).get(`${scope}[school_public_id]`)
  return typeof school === "string" ? school : null
}

/** Les niveaux qui ont une classe active, en pastilles. */
export function SchoolLevels({ scope, picker }: { scope: SchoolScope; picker: ClassPickerState }) {
  const levels = picker.levels.data?.levels ?? null
  return (
    <PickerList id="picker_levels" list={picker.levels} rows={levels}>
      <p className="sr-only">{t(".levels_found", { count: levels?.length ?? 0 })}</p>
      <div className="flex flex-wrap gap-2">
        {levels?.map(({ slug, name }) => (
          // Le radio, sans apparence, couvre toute la pastille : le doigt, la souris et les flèches du clavier le trouvent.
          <label
            key={slug}
            className="relative inline-flex h-10 min-w-16 items-center justify-center rounded-full border border-line bg-white px-5 font-display text-sm font-medium text-ink transition has-checked:border-brand has-checked:bg-brand has-checked:text-on-brand"
          >
            <input
              type="radio"
              name={`${scope}[level_slug]`}
              id={`${scope}_level_slug_${slug}`}
              value={slug}
              checked={picker.levelSlug === slug}
              onChange={(event) => picker.pickLevel(slug, checkedSchool(event.currentTarget, scope))}
              required
              className="absolute inset-0 cursor-pointer appearance-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            />
            {name}
          </label>
        ))}
      </div>
    </PickerList>
  )
}
