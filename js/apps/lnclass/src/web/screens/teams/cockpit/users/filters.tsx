import { UserSegments } from "@lnclass/domain/analytics/entities/user-segments"
import type { USER_APPS, UsersModel } from "#contracts/teams/cockpit/users.ts"
import users from "#i18n/generated/teams/cockpit/users.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import type { Choice } from "#web/components/field.tsx"
import { SearchForm } from "#web/components/search-form.tsx"
import { useHydrated } from "#web/lib/shell-context.tsx"
import { withQuery } from "../../cockpit-helper.ts"
import { COCKPIT_PATHS } from "../tabs.tsx"

/** Recopiées, mais vérifiées par le type : importer la valeur enverrait zod (22 Ko) au navigateur. */
const APPS: typeof USER_APPS = ["installed", "not_installed"]

const t = scope(users, "teams.cockpit.users.filters")

export const isFiltered = (filters: UsersModel["filters"]): boolean => Object.values(filters).some((value) => value !== null)

export const ClearFilters = ({ role }: Pick<UsersModel, "role">) => (
  <A
    href={withQuery(COCKPIT_PATHS.users, { role })}
    className="inline-flex min-h-tap items-center text-sm text-brand underline focus-visible:outline-2 focus-visible:outline-brand"
  >
    {t(".clear")}
  </A>
)

/** Envoyé dès qu'une liste change ; « Filtrer » sert sans JavaScript. */
export function Filters({ role, filters, list }: Pick<UsersModel, "role" | "filters" | "list">) {
  const isHydrated = useHydrated()
  const choicesOf = (options: readonly { publicId: string; name: string }[] = []): Choice[] =>
    options.map(({ name, publicId }) => [name, publicId])
  return (
    <SearchForm action={COCKPIT_PATHS.users} className="mb-5 rounded-card border border-line bg-white p-4">
      <input type="hidden" name="role" value={role} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select name="school" label={t(".school")} value={filters.school} choices={[[t(".all_m"), ""], ...choicesOf(list?.schools)]} />
        {filters.school !== null && role === "students" && (
          <Select
            name="classroom"
            label={t(".classroom")}
            value={filters.classroom}
            choices={[[t(".all_f"), ""], ...choicesOf(list?.classrooms)]}
          />
        )}
        <Select
          name="segment"
          label={t(".segment")}
          value={filters.segment}
          choices={[[t(".all_m"), ""], ...UserSegments.SEGMENTS.map((segment): Choice => [t(`.segments.${segment}`), segment])]}
        />
        <Select
          name="app"
          label={t(".app")}
          value={filters.app}
          choices={[[t(".all_f"), ""], ...APPS.map((app): Choice => [t(`.apps.${app}`), app])]}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <button
          type="submit"
          hidden={isHydrated}
          className="inline-flex min-h-tap items-center rounded-ln bg-mist px-5 text-sm font-medium text-ink hover:bg-line focus-visible:outline-2 focus-visible:outline-brand"
        >
          {t(".apply")}
        </button>
        {isFiltered(filters) && <ClearFilters role={role} />}
      </div>
    </SearchForm>
  )
}

const Select = ({ name, label, value, choices }: { name: string; label: string; value: string | null; choices: readonly Choice[] }) => (
  <div>
    <label htmlFor={`users_${name}`} className="mb-1 block text-xs font-medium text-mute">
      {label}
    </label>
    <select
      key={value}
      id={`users_${name}`}
      name={name}
      defaultValue={value ?? ""}
      className="min-h-tap w-full rounded-ln border border-line bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-brand"
    >
      {choices.map(([text, choice]) => (
        <option key={choice} value={choice}>
          {text}
        </option>
      ))}
    </select>
  </div>
)
