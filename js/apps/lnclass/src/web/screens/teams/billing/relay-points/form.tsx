import { RelayPointInput } from "@lnclass/domain/billing/dtos/relay-point-input"
import type { SchoolChoice } from "#contracts/teams/billing/relay-points.ts"
import billing from "#i18n/generated/teams/billing_relay_points.ts"
import { scope } from "#i18n/index.ts"
import { CheckboxGroup } from "#web/components/choice-group.tsx"
import { Field } from "#web/components/field.tsx"

const t = scope(billing, "teams.billing.relay_points.form")
const label = scope(billing, "activemodel.attributes.dtos/billing/relay_point_input")

/** Les champs d'un point relais, à la création et à la modification. */
export const RelayPointFields = ({ schoolChoices }: { schoolChoices: readonly SchoolChoice[] }) => (
  <>
    <Field
      name="name"
      label={label(".name")}
      required
      maxLength={RelayPointInput.NAME_MAX}
      autofocus
      autoComplete="off"
      placeholder={t(".name_placeholder")}
    />
    <Field
      name="location"
      label={label(".location")}
      required
      maxLength={RelayPointInput.LOCATION_MAX}
      autoComplete="off"
      placeholder={t(".location_placeholder")}
    />
    <Field
      name="phone"
      label={label(".phone")}
      as="tel"
      required
      maxLength={20}
      autoComplete="off"
      inputMode="tel"
      placeholder="07 00 00 00 00"
    />
    <CheckboxGroup name="school_ids" choices={schoolChoices} label={t(".schools")} hint={t(".schools_hint")} columns={1} />
    <Field name="active" as="checkbox" label={t(".active")} />
  </>
)
