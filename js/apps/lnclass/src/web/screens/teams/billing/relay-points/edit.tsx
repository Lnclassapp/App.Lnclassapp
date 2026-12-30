import type { EditRelayPointModel } from "#contracts/teams/billing/relay-points.ts"
import billing from "#i18n/generated/teams/billing_relay_points.ts"
import { scope } from "#i18n/index.ts"
import { FormWindow } from "../form-window.tsx"
import { RelayPointFields } from "./form.tsx"

const t = scope(billing, "teams.billing.relay_points.edit")

export const EditRelayPoint = ({ publicId, values, schoolChoices }: EditRelayPointModel) => (
  <FormWindow
    id="relay-point-modal"
    title={t(".title")}
    pageTitle={t(".title")}
    submit={t(".submit")}
    submitting={t(".submitting")}
    cancel={t(".cancel")}
    form={{
      id: "relay-point-form",
      action: `/teams/points-relais/${publicId}`,
      method: "patch",
      scope: "relay_point",
      values,
      top: true,
    }}
  >
    <RelayPointFields schoolChoices={schoolChoices} />
  </FormWindow>
)
