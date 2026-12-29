import type { NewRemittanceModel } from "#contracts/teams/billing/remittances.ts"
import billing from "#i18n/generated/teams/billing_cashbox.ts"
import { scope } from "#i18n/index.ts"
import { useFrame } from "#web/lib/frame.ts"
import { useVisit } from "#web/lib/navigation-hooks.ts"
import { FormWindow } from "../form-window.tsx"
import { RemittanceFields } from "./form.tsx"

const t = scope(billing, "teams.billing.remittances.new")

/** Saisir un versement : la page en dessous (caisse ou fiche) se relit ; ouverte seule, la fenêtre mène à la caisse. */
export function NewRemittance({ relayPoints, values }: NewRemittanceModel) {
  const frame = useFrame()
  const visit = useVisit()
  const toCashbox = () => {
    void visit("/teams/caisse")
    return false
  }
  return (
    <FormWindow
      id="remittance-modal"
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
        onSuccess: frame ? undefined : toCashbox,
      }}
    >
      <RemittanceFields relayPoints={relayPoints} />
    </FormWindow>
  )
}
