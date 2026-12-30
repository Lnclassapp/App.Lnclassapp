import type { EditMaterialModel } from "#contracts/teams/materials.ts"
import materials from "#i18n/generated/teams/materials.ts"
import { scope } from "#i18n/index.ts"
import { FormWindow } from "../taxonomy-parts.tsx"
import { MaterialForm } from "./form.tsx"

const t = scope(materials, "teams.materials.edit")

/** Une matière à modifier ; son code ne change jamais. */
export const EditMaterial = ({ slug, values }: EditMaterialModel) => (
  <FormWindow
    id="material-modal"
    home="/teams/materials"
    form="material-form"
    title={t(".title")}
    submit={t(".submit")}
    cancel={t(".cancel")}
    icon="check"
  >
    <MaterialForm action={`/teams/materials/${slug}`} method="patch" values={values} />
  </FormWindow>
)
