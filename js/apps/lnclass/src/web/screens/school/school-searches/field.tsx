import { SCHOOL_TERM, type SchoolScope, type SchoolSearchModel } from "#contracts/school/school-searches.ts"
import schoolSearches from "#i18n/generated/school/school_searches.ts"
import { scope as translations } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { FIELD_INPUT, FIELD_INVALID, FIELD_VALID, RequiredMark } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import type { Errors } from "#web/lib/api.ts"
import { cx } from "#web/lib/cx.ts"
import { type SchoolSearchEvents, useSchoolSearch } from "../use-school-search.ts"
import { registerOf, SchoolResults } from "./index.tsx"

const t = translations(schoolSearches, "school.school_searches.field")

export type SchoolSearchFieldProps = SchoolSearchEvents & {
  /** Le préfixe des champs du formulaire hôte. */
  scope: SchoolScope
  search: SchoolSearchModel
  error?: string | null | undefined
  /**
   * Sans JavaScript, « Chercher » envoie un formulaire GET distinct dès que l'hôte porte un code secret (jamais le PIN dans l'adresse) ;
   * sinon l'hôte lui-même, en GET, vers `fallbackUrl`.
   */
  searchForm?: string | undefined
  fallbackUrl?: string | undefined
  /** L'hôte titre déjà son étape du même mot ; le libellé reste lu par les lecteurs d'écran. */
  labelHidden?: boolean
}

/** L'erreur à montrer sous le champ : celle de l'établissement, sinon celle de la DRENA déduite (établissement introuvable). */
export const schoolError = (errors: Errors): string | null => errors["school_public_id"]?.[0] ?? errors["drena_public_id"]?.[0] ?? null

/** Le champ « Ton établissement » : on tape quelques lettres, on coche un résultat. */
export function SchoolSearchField({
  scope,
  search: model,
  error,
  searchForm,
  fallbackUrl,
  labelHidden = false,
  onPicked,
  onCleared,
}: SchoolSearchFieldProps) {
  const search = useSchoolSearch(model, { onPicked, onCleared })
  const register = registerOf(scope)
  const errorId = `${scope}_school_public_id_error`
  const target = searchForm ? { form: searchForm } : { formAction: fallbackUrl, formMethod: "get", formNoValidate: true }
  return (
    <div className="flex min-w-0 flex-col">
      <label htmlFor="school_q" className={labelHidden ? "sr-only" : "mb-1.5 block text-sm font-medium text-ink"}>
        {t(`.label.${register}`)}
        <RequiredMark />
      </label>
      <input
        type="search"
        name="school_q"
        id="school_q"
        form={searchForm}
        defaultValue={model.term ?? ""}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={SCHOOL_TERM.max}
        placeholder={t(".placeholder")}
        className={cx(FIELD_INPUT, "min-h-tap", error ? FIELD_INVALID : FIELD_VALID)}
        aria-controls="school_results"
        aria-describedby={error ? `school_q_hint ${errorId}` : "school_q_hint"}
        aria-invalid={error ? "true" : undefined}
        onChange={(event) => search.queue(event.currentTarget.value)}
        onKeyDown={search.searchOnEnter}
      />
      <p id="school_q_hint" className="mt-1.5 text-sm text-mute">
        {t(`.hint.${register}`)}
      </p>
      {error && (
        <p id={errorId} className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-error">
          <Icon name="exclamation-circle" variant="mini" size="sm" />
          {error}
        </p>
      )}
      <noscript>
        <Button type="submit" variant="secondary" size="sm" icon="magnifying-glass" className="mt-2" {...target}>
          {t(".search")}
        </Button>
      </noscript>
      <SchoolResults scope={scope} search={search} />
    </div>
  )
}
