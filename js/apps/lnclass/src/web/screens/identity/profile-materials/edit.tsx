import type { EditProfileMaterialsModel } from "#contracts/identity/profile-materials.ts"
import texts from "#i18n/generated/identity/profile_materials.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { CheckboxGroup } from "#web/components/choice-group.tsx"
import { ProfileWindow } from "../profile-window.tsx"

const t = scope(texts, "identity.profile_materials.edit")

/** « Mes matières » : une à trois matières pour l'établissement en cours. */
export const EditProfileMaterials = ({ options, schoolName, values }: EditProfileMaterialsModel) => (
  <ProfileWindow name="profile-materials" title={t(".title")} cancel={t(".cancel")} submit={t(".submit")} icon="check">
    <ActionForm action="/profile/materials" method="patch" scope="profile_materials" values={values} id="profile-materials-form">
      <CheckboxGroup
        name="material_slugs"
        label={t(".label")}
        hint={t(".hint", { school: schoolName })}
        choices={options.map(({ slug, name }) => [name, slug])}
        columns={2}
      />
      <p className="mt-3 text-sm text-mute">{t(".kept_assignments")}</p>
    </ActionForm>
  </ProfileWindow>
)
