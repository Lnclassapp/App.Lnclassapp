import { RemittanceInput } from "@lnclass/domain/billing/dtos/remittance-input"
import type { NewRemittanceModel } from "#contracts/teams/billing/remittances.ts"
import billing from "#i18n/generated/teams/billing_cashbox.ts"
import { scope } from "#i18n/index.ts"
import { Field } from "#web/components/field.tsx"

const t = scope(billing, "teams.billing.remittances.form")
const label = scope(billing, "activemodel.attributes.dtos/billing/remittance_input")

/** Les champs d'un versement. */
export const RemittanceFields = ({ relayPoints }: Pick<NewRemittanceModel, "relayPoints">) => (
  <>
    <Field
      name="relay_point_public_id"
      label={label(".relay_point_public_id")}
      as="select"
      required
      prompt={t(".relay_point_prompt")}
      choices={relayPoints}
    />
    <Field
      name="amount_xof"
      label={label(".amount_xof")}
      required
      inputMode="text"
      autoComplete="off"
      placeholder={t(".amount_placeholder")}
      hint={t(".amount_hint")}
    />
    <Field name="received_at" label={label(".received_at")} type="datetime-local" hint={t(".received_at_hint")} />
    <Field
      name="reference"
      label={label(".reference")}
      maxLength={RemittanceInput.REFERENCE_MAX}
      autoComplete="off"
      placeholder={t(".reference_placeholder")}
    />
    <Field name="reason" label={label(".reason")} as="textarea" maxLength={RemittanceInput.REASON_MAX} rows={2} hint={t(".reason_hint")} />
  </>
)
