import { CardBatch } from "@lnclass/domain/billing/entities/card-batch"
import { Offer } from "@lnclass/domain/billing/entities/offer"
import type { NewCardBatchModel } from "#contracts/teams/billing/card-batches.ts"
import billing from "#i18n/generated/teams/billing_relay_points.ts"
import { scope } from "#i18n/index.ts"
import { RadioGroup } from "#web/components/choice-group.tsx"
import { Field } from "#web/components/field.tsx"
import { FormWindow } from "../form-window.tsx"

const t = scope(billing, "teams.billing.card_batches.new")
const label = scope(billing, "activemodel.attributes.dtos/billing/card_batch_input")

/** Un lot de cartes pour ce point relais ; créé, sa planche s'ouvre. */
export const NewCardBatch = ({ relayPoint, values }: NewCardBatchModel) => (
  <FormWindow
    id="card-batch-modal"
    title={t(".title", { name: relayPoint.name })}
    // Comme en Rails, dont la page seule n'a pas reçu le nom.
    pageTitle={t(".title", { name: "%{name}" })}
    submit={t(".submit")}
    submitting={t(".submitting")}
    cancel={t(".cancel")}
    icon="plus"
    form={{
      id: "card-batch-form",
      action: `/teams/points-relais/${relayPoint.publicId}/lots`,
      scope: "card_batch",
      values,
      top: true,
    }}
  >
    <Field
      name="quantity"
      label={label(".quantity")}
      as="number"
      required
      min={1}
      max={CardBatch.MAX_QUANTITY}
      inputMode="numeric"
      autofocus
      hint={t(".quantity_hint", { max: CardBatch.MAX_QUANTITY })}
    />
    <RadioGroup
      name="unit_price_xof"
      label={t(".price")}
      required
      columns={1}
      choices={[
        [t(".price_offer"), Offer.PRICE_XOF],
        [t(".price_free"), 0],
      ]}
    />
  </FormWindow>
)
