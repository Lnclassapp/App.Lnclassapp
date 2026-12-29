import type { FormErrors } from "#contracts/classroom/class-picker.ts"
import type { SchoolSearchModel } from "#contracts/school/school-searches.ts"
import { toSentence } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import type { ActionOptions } from "#web/lib/use-action.ts"
import { SchoolSearchField, schoolError } from "../school-searches/field.tsx"

const SEARCH_FORM = "school-join-search"

type Props = {
  getUrl: string
  postUrl: string
  submitLabel: string
  search: SchoolSearchModel
  errors: FormErrors
  onFailure: NonNullable<ActionOptions<unknown>["onFailure"]>
  /** L'envoi accepté quitte le panneau « Mon compte ». */
  top?: boolean
}

/** Rejoindre un établissement cherché en tapant : l'écran d'attente et « Mes établissements ». */
export const JoinFields = ({ getUrl, postUrl, submitLabel, search, errors, onFailure, top }: Props) => (
  <>
    {/* Sans JavaScript, la recherche revient en GET et liste ses résultats, cochés puis envoyés par « Rejoindre ». */}
    <form id={SEARCH_FORM} action={getUrl} method="get" />
    <ActionForm
      action={postUrl}
      scope="school_join"
      id="school-join-form"
      className="flex flex-col gap-4"
      onFailure={onFailure}
      {...(top && { top })}
    >
      {errors.base && errors.base.length > 0 && (
        <div role="alert" className="flex items-start gap-2 rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
          <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
          <p>{toSentence(errors.base)}</p>
        </div>
      )}
      <SchoolSearchField scope="school_join" search={search} error={schoolError(errors)} searchForm={SEARCH_FORM} />
      <Button type="submit" full>
        {submitLabel}
      </Button>
    </ActionForm>
  </>
)
