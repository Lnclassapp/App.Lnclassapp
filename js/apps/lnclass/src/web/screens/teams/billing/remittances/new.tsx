import type { NewRemittanceModel } from "#contracts/teams/billing/remittances.ts"
import billing from "#i18n/generated/teams/billing_cashbox.ts"
import { scope } from "#i18n/index.ts"
import { FormWindow } from "../form-window.tsx"
import { RemittanceFields } from "./form.tsx"

const t = scope(billing, "teams.billing.remittances.new")

/** Saisir un versement : la page en dessous (caisse ou fiche) se relit . */
export function NewRemittance({ relayPoints, values }: NewRemittanceModel) {
  return (
    <FormWindow
      id="remittance-modal"
      home="/teams/caisse"
      title={t(".title")}
      pageTitle={t(".title")}
      submit={t(".submit")}
      submitting={t(".submitting")}
      cancel={t(".cancel")}
      icon="banknotes"
      form={{
        id: "remittance-form",
        action: "/teams/versements",
        scope: "remittance",
        values,
      }}
    >
      <RemittanceFields relayPoints={relayPoints} />
    </FormWindow>
  )
}
