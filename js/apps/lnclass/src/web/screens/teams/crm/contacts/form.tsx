import { Contact } from "@lnclass/domain/crm/entities/contact"
import type { NewContactModel } from "#contracts/teams/crm/contacts.ts"
import common from "#i18n/generated/teams/crm/common.ts"
import contacts from "#i18n/generated/teams/crm/contacts.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Field } from "#web/components/field.tsx"

const t = scope(contacts, "teams.crm.contacts.form")
const label = scope(common, "teams.crm.common")

export const ContactForm = ({ schoolPublicId }: NewContactModel) => (
  <ActionForm action={`/teams/schools/${schoolPublicId}/contacts`} scope="contact" id="contact-form" className="space-y-5">
    <Field name="full_name" required label={t(".full_name")} maxLength={Contact.NAME_MAX} autoComplete="off" />
    {/* Un choix vide en tête, comme Rails pour un champ obligatoire : la fonction ne se devine pas. */}
    <Field
      name="position"
      as="select"
      required
      label={t(".position")}
      prompt=""
      choices={Contact.POSITIONS.map((position) => [label(`.positions.${position}`), position])}
    />
    <Field name="phone" as="tel" inputMode="tel" autoComplete="off" label={t(".phone")} hint={t(".phone_hint")} />
    <Field
      name="note"
      as="textarea"
      label={t(".note")}
      rows={3}
      maxLength={Contact.NOTE_MAX}
      hint={t(".note_hint", { count: Contact.NOTE_MAX })}
    />
  </ActionForm>
)
