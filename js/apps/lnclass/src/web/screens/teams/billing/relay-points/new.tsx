import type { NewRelayPointModel } from "#contracts/teams/billing/relay-points.ts"
import billing from "#i18n/generated/teams/billing_relay_points.ts"
import { scope } from "#i18n/index.ts"
import { FormWindow } from "../form-window.tsx"
import { RelayPointFields } from "./form.tsx"

const t = scope(billing, "teams.billing.relay_points.new")

export const NewRelayPoint = ({ values, schoolChoices }: NewRelayPointModel) => (
  <FormWindow
    id="relay-point-modal"
    title={t(".title")}
    pageTitle={t(".title")}
    submit={t(".submit")}
    submitting={t(".submitting")}
    cancel={t(".cancel")}
    icon="plus"
    form={{ id: "relay-point-form", action: "/teams/points-relais", scope: "relay_point", values, top: true }}
  >
    <RelayPointFields schoolChoices={schoolChoices} />
  </FormWindow>
)
