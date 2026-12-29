import texts from "#i18n/generated/identity/profile_contacts.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Field } from "#web/components/field.tsx"
import { useTone } from "#web/lib/tone.ts"
import { ProfileWindow } from "../profile-window.tsx"

const t = scope(texts, "identity.profile_contacts.edit")
const labels = texts.activemodel.attributes["dtos/identity/contact_change_input"]

/** « Changer mon numéro » : le code secret, puis deux fois le nouveau numéro ; après un refus, le code est vidé. */
export function EditProfileContact() {
  const tone = useTone(t)
  const number = { as: "tel", required: true, maxLength: 15, inputMode: "tel", placeholder: t(".contact_placeholder") } as const
  return (
    <ProfileWindow name="contact-change" title={t(".title")} cancel={t(".cancel")} submit={t(".submit")} icon="phone">
      <p className="mb-5 text-sm text-mute">{tone(".intro")}</p>
      <ActionForm action="/profile/contact" method="patch" scope="contact_change" id="contact-change-form" className="space-y-5">
        <Alert />
        <Field
          name="current_pin"
          label={labels.current_pin}
          as="password"
          reveal
          required
          maxLength={4}
          inputMode="numeric"
          autoComplete="current-password"
          hint={tone(".current_pin_hint")}
        />
        <Field name="contact" label={labels.contact} {...number} autoComplete="tel" />
        <Field name="contact_confirmation" label={labels.contact_confirmation} {...number} autoComplete="off" />
      </ActionForm>
    </ProfileWindow>
  )
}
