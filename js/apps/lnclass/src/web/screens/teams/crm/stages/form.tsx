import { Account } from "@lnclass/domain/crm/entities/account"
import { Stage } from "@lnclass/domain/crm/entities/stage"
import type { StageModel } from "#contracts/teams/crm/stages.ts"
import common from "#i18n/generated/teams/crm/common.ts"
import stages from "#i18n/generated/teams/crm/stages.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { RadioGroup } from "#web/components/choice-group.tsx"
import { Field } from "#web/components/field.tsx"

const t = scope(stages, "teams.crm.stages.form")
const label = scope(common, "teams.crm.common")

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
    <Alert />
    <RadioGroup name="stage" label={t(".stage")} columns={1} choices={Stage.TYPEABLE.map((stage) => [label(`.stages.${stage}`), stage])} />
    <Field
      name="lost_reason"
      as="select"
      label={t(".lost_reason")}
      hint={t(".lost_reason_hint")}
      prompt={t(".prompt")}
      choices={Account.LOST_REASONS.map((reason) => [label(`.lost_reasons.${reason}`), reason])}
    />
  </ActionForm>
)
