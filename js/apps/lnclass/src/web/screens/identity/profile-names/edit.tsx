import type { EditProfileNameModel } from "#contracts/identity/profile-names.ts"
import texts from "#i18n/generated/identity/profiles.ts"
import common from "#i18n/generated/shared/common.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Field } from "#web/components/field.tsx"
import { ProfileWindow } from "../profile-window.tsx"

const t = scope(texts, "identity.profile_names.edit")
const labels = common.activemodel.attributes["dtos/identity/person_name_input"]

/** « Modifier mon nom ». */
export const EditProfileName = ({ values }: EditProfileNameModel) => (
  <ProfileWindow name="profile-name" title={t(".title")} cancel={t(".cancel")} submit={t(".submit")} icon="check">
    <ActionForm action="/profile/name" method="patch" scope="profile_name" values={values} id="profile-name-form" className="space-y-5">
      <Field name="last_name" label={labels.last_name} required maxLength={50} autoComplete="family-name" />
      <Field name="first_name" label={labels.first_name} required maxLength={80} autoComplete="given-name" />
    </ActionForm>
  </ProfileWindow>
)
