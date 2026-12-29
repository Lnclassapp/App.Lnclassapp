import type { NewMaterialModel } from "#contracts/teams/materials.ts"
import materials from "#i18n/generated/teams/materials.ts"
import { scope } from "#i18n/index.ts"
import { FormWindow } from "../taxonomy-parts.tsx"
import { MaterialForm } from "./form.tsx"

const t = scope(materials, "teams.materials.new")

/** Une matière à créer ; aucune catégorie n'est choisie d'avance. */
export const NewMaterial = ({ values }: NewMaterialModel) => (
  <FormWindow
    id="material-modal"
    home="/teams/materials"
    form="material-form"
    title={t(".title")}
    submit={t(".submit")}
    cancel={t(".cancel")}
    icon="plus"
  >
    <MaterialForm action="/teams/materials" values={values} />
  </FormWindow>
)
