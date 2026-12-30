import { Contact } from "@lnclass/domain/crm/entities/contact"
import { Interaction } from "@lnclass/domain/crm/entities/interaction"
import type { InteractionFormModel } from "#contracts/teams/crm/dictations.ts"
import common from "#i18n/generated/teams/crm/common.ts"
import interactions from "#i18n/generated/teams/crm/interactions.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { RadioGroup } from "#web/components/choice-group.tsx"
import { Field } from "#web/components/field.tsx"

const t = scope(interactions, "teams.crm.interactions.form")
const label = scope(common, "teams.crm.common")

/** Le formulaire « Noter un échange », vide ou pré-rempli par une dictée ; ses boutons (`form="interaction-form"`) sont hors de lui. */
export const InteractionForm = ({ schoolPublicId, values, contacts }: InteractionFormModel) => (
  <ActionForm
    action={`/teams/schools/${schoolPublicId}/interactions`}
    scope="interaction"
    id="interaction-form"
    className="space-y-5"
    values={{ ...values, create_follow_up: values.create_follow_up ? "1" : "0" }}
  >
    <input type="hidden" name="interaction[source]" value={values.source} autoComplete="off" />
    <RadioGroup
      name="kind"
      label={t(".kind")}
      required
      columns={3}
      choices={Interaction.KINDS.map((kind) => [label(`.interaction_kinds.${kind}`), kind])}
    />
    <div className="grid gap-5 sm:grid-cols-2">
      <Field name="occurred_at" label={t(".occurred_at")} required as="datetime-local" />
      <Field
        name="contact_public_id"
        as="select"
        label={t(".contact")}
        choices={contacts.map(({ name, publicId }) => [name, publicId])}
        prompt={t(".contact_other")}
      />
    </div>
    <Field name="contact_name" label={t(".contact_name")} maxLength={Contact.NAME_MAX} autoComplete="off" hint={t(".contact_name_hint")} />
    <RadioGroup
      name="outcome"
      label={t(".outcome")}
      required
      columns={3}
      choices={Interaction.OUTCOMES.map((outcome) => [label(`.outcomes.${outcome}`), outcome])}
    />
    <Field name="next_step" label={t(".next_step")} maxLength={Interaction.NEXT_STEP_MAX} autoComplete="off" />
    <Field
      name="note"
      as="textarea"
      label={t(".note")}
      rows={4}
      maxLength={Interaction.NOTE_MAX}
      hint={`${t(".note_hint", { count: Interaction.NOTE_MAX })} ${t(".note_pupil_hint")}`}
    />
    <div className="space-y-3 rounded-ln bg-mist p-4">
      <Field name="create_follow_up" as="checkbox" label={t(".create_follow_up")} />
      <Field name="follow_up_due_on" as="date" label={t(".follow_up_due_on")} />
    </div>
  </ActionForm>
)
