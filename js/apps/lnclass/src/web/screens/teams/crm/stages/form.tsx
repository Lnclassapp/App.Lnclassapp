import { Account } from "@lnclass/domain/crm/entities/account"
import { Stage } from "@lnclass/domain/crm/entities/stage"
import type { StageModel } from "#contracts/teams/crm/stages.ts"
import common from "#i18n/generated/teams/crm/common.ts"
import stages from "#i18n/generated/teams/crm/stages.ts"
import { scope, toSentence } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { RadioGroup } from "#web/components/choice-group.tsx"
import { Field } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"

const t = scope(stages, "teams.crm.stages.form")
const label = scope(common, "teams.crm.common")

/** Un refus qui ne vise aucun champ : quelqu'un vient de modifier l'école. */
export const BaseError = ({ messages }: { messages: readonly string[] | undefined }) =>
  messages?.length ? (
    <div role="alert" className="flex items-start gap-2 rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
      <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
      <p>{toSentence(messages)}</p>
    </div>
  ) : null

export const StageForm = ({ schoolPublicId, values }: Pick<StageModel, "schoolPublicId" | "values">) => (
  // Relu après une écriture, le formulaire repart des nouvelles valeurs.
  <ActionForm
    key={`${values.stage} ${values.lost_reason}`}
    action={`/teams/schools/${schoolPublicId}/stage`}
    method="patch"
    scope="stage"
    id="crm-stage-form"
    className="space-y-5"
    values={values}
  >
    {({ errors }) => (
      <>
        <BaseError messages={errors.base} />
        <RadioGroup
          name="stage"
          label={t(".stage")}
          columns={1}
          choices={Stage.TYPEABLE.map((stage) => [label(`.stages.${stage}`), stage])}
        />
        <Field
          name="lost_reason"
          as="select"
          label={t(".lost_reason")}
          hint={t(".lost_reason_hint")}
          prompt={t(".prompt")}
          choices={Account.LOST_REASONS.map((reason) => [label(`.lost_reasons.${reason}`), reason])}
        />
      </>
    )}
  </ActionForm>
)
