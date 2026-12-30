import type { SchoolScope } from "#contracts/school/school-searches.ts"
import schoolSearches from "#i18n/generated/school/school_searches.ts"
import { scope as translations } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { EmptyState, ErrorState } from "#web/components/states.tsx"
import type { SchoolSearch } from "../use-school-search.ts"

const t = translations(schoolSearches, "school.school_searches.index")
const tField = translations(schoolSearches, "school.school_searches.field")

/** L'élève est tutoyé, l'enseignant vouvoyé. */
export const registerOf = (scope: SchoolScope): "tu" | "vous" =>
  scope === "teacher_registration" || scope === "school_join" ? "vous" : "tu"

/** Les établissements trouvés, chacun avec sa DRENA, en boutons radio ; sans recherche, l'établissement choisi seul. */
export function SchoolResults({ scope, search }: { scope: SchoolScope; search: SchoolSearch }) {
  return (
    <div
      id="school_results"
      className="block transition-opacity aria-busy:opacity-50"
      aria-live="polite"
      aria-busy={search.list.loading || undefined}
    >
      <Results scope={scope} search={search} />
    </div>
  )
}

function Results({ scope, search }: { scope: SchoolScope; search: SchoolSearch }) {
  const { list, picked, only, pick } = search
  const register = registerOf(scope)
  if (list.failure)
    return (
      <div className="mt-2">
        <ErrorState
          title={t(".load_error")}
          message={list.failure === "rate_limited" ? t(".rate_limited") : tField(".load_error_message")}
          retryLabel={t(".retry")}
          onRetry={list.retry}
        />
      </div>
    )
  const result = list.data?.result
  if (!result) return null
  if (result.rows.length === 0)
    return (
      <div className="mt-2">
        <EmptyState title={t(".not_found_title")} description={t(`.not_found_description.${register}`)} icon="magnifying-glass" />
      </div>
    )
  return (
    <>
      <fieldset className="mt-2 min-w-0">
        <legend className="sr-only">{t(".found", { count: result.rows.length })}</legend>
        <ul className="divide-y divide-line overflow-hidden rounded-ln border border-line bg-white">
          {(only ? [only] : result.rows).map((row) => {
            const id = `${scope}_school_public_id_${row.publicId}`
            return (
              <li key={row.publicId} className="has-checked:bg-brand-soft">
                <label htmlFor={id} className="relative flex min-h-12 items-center gap-3 px-4 py-3">
                  <input
                    type="radio"
                    name={`${scope}[school_public_id]`}
                    id={id}
                    value={row.publicId}
                    checked={picked === row.publicId}
                    onChange={() => pick(row)}
                    required
                    className="peer absolute inset-0 size-full cursor-pointer appearance-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
                  />
                  <span className="min-w-0 flex-1 font-medium text-ink">{row.name}</span>
                  <span className="max-w-2/5 shrink-0 text-right text-xs text-mute">{t(".drena", { name: row.drenaName })}</span>
                  <Icon name="check-circle" variant="mini" className="hidden shrink-0 text-brand peer-checked:block" />
                </label>
              </li>
            )
          })}
        </ul>
      </fieldset>
      {result.more && !only && <p className="mt-2 text-sm text-mute">{t(`.more.${register}`)}</p>}
    </>
  )
}
