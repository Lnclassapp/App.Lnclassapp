import texts from "#i18n/generated/identity/profile_pins.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Field } from "#web/components/field.tsx"
import { useTone } from "#web/lib/tone.ts"
import { ProfileWindow } from "../profile-window.tsx"

const t = scope(texts, "identity.profile_pins.edit")
const labels = texts.activemodel.attributes["dtos/identity/pin_change_input"]
const PIN = { as: "password", reveal: true, required: true, maxLength: 4, inputMode: "numeric" } as const

/** « Changer mon code secret » : l'actuel, puis deux fois le nouveau ; après un refus, les trois champs sont vidés. */
export function EditProfilePin() {
  const tone = useTone(t)
  return (
    <ProfileWindow name="profile-pin" title={t(".title")} cancel={t(".cancel")} submit={t(".submit")} icon="key">
      <p className="mb-5 text-sm text-mute">{tone(".intro")}</p>
      <ActionForm action="/profile/pin" method="patch" scope="pin_change" id="profile-pin-form" className="space-y-5">
        <Alert />
        <Field name="current_pin" label={labels.current_pin} {...PIN} autoComplete="current-password" />
        <Field name="pin" label={labels.pin} {...PIN} autoComplete="new-password" hint={tone(".pin_hint")} />
        <Field name="pin_confirmation" label={labels.pin_confirmation} {...PIN} autoComplete="new-password" />
      </ActionForm>
    </ProfileWindow>
  )
}
