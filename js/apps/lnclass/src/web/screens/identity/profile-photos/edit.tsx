import type { EditProfilePhotoModel } from "#contracts/identity/profile-photos.ts"
import texts from "#i18n/generated/identity/profile_photos.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Avatar } from "#web/components/avatar.tsx"
import { Button } from "#web/components/button.tsx"
import { FieldError, RequiredMark } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"
import { useFormField } from "#web/lib/forms.ts"
import { useTone } from "#web/lib/tone.ts"
import { ProfileWindow } from "../profile-window.tsx"
import { usePhotoPicker } from "../use-photo-picker.ts"

const t = scope(texts, "identity.profile_photos.edit")
const ACTION = "/profile/photo"
const FILE_INPUT =
  "block w-full cursor-pointer rounded-ln border bg-white text-sm text-ink file:mr-4 file:min-h-tap file:cursor-pointer " +
  "file:border-0 file:bg-mist file:px-4 file:font-medium"

/** « Ma photo » : la photo actuelle ou l'aperçu recadré, le choix d'un fichier, le retrait. */
export function EditProfilePhoto({ displayName, photoUrl }: EditProfilePhotoModel) {
  const tone = useTone(t)
  const picker = usePhotoPicker({ unreadableMessage: tone(".unreadable") })
  return (
    <ProfileWindow name="profile-photo" title={t(".title")} cancel={t(".cancel")} submit={t(".submit")} icon="check">
      <ActionForm
        action={ACTION}
        method="patch"
        scope="profile_photo"
        id="profile-photo-form"
        className="space-y-5"
        onSubmit={picker.onSubmit}
        onFailure={({ status }) => status === 422 && picker.reset()}
      >
        <Alert />
        <div className="flex justify-center">
          <div hidden={picker.preview !== null}>
            <Avatar name={displayName} src={photoUrl} size="xl" />
          </div>
          <img
            hidden={picker.preview === null}
            src={picker.preview ?? undefined}
            alt={tone(".preview")}
            className="size-28 rounded-full object-cover"
          />
        </div>
        <PhotoField picker={picker} />
      </ActionForm>
      {photoUrl && (
        <ActionForm action={ACTION} method="delete" className="mt-5 border-t border-line pt-4">
          <Button type="submit" variant="secondary" size="sm" icon="trash">
            {t(".remove")}
          </Button>
        </ActionForm>
      )}
    </ProfileWindow>
  )
}

function PhotoField({ picker }: { picker: ReturnType<typeof usePhotoPicker> }) {
  const tone = useTone(t)
  const { id, name, error, aria } = useFormField("photo", { hint: true })
  const unreadableId = `${id}_unreadable`
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={cx("block text-sm font-medium text-ink", error && "mb-0")}>
        {texts.activemodel.attributes["dtos/identity/profile_photo_input"].photo}
        <RequiredMark />
      </label>
      <input
        ref={picker.input}
        type="file"
        id={id}
        name={name}
        accept="image/jpeg,image/png,image/webp,image/*"
        required
        aria-invalid={error || picker.unreadable ? "true" : undefined}
        aria-describedby={cx(aria["aria-describedby"], picker.unreadable && unreadableId)}
        onChange={picker.onChange}
        className={cx(FILE_INPUT, error ? "mb-0 border-error" : "border-line")}
      />
      <p id={`${id}_hint`} className="text-sm text-mute">
        {tone(".hint")}
      </p>
      {/* L'image se décode en une image vide : rien n'est envoyé. */}
      <p hidden={!picker.unreadable} id={unreadableId} role="alert" className="flex items-center gap-1.5 text-sm font-medium text-error">
        <Icon name="exclamation-circle" variant="mini" size="sm" />
        {tone(".unreadable")}
      </p>
      {error && <FieldError id={`${id}_error`}>{error}</FieldError>}
    </div>
  )
}
