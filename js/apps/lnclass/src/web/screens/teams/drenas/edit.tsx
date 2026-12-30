import type { EditDrenaModel } from "#contracts/teams/drenas.ts"
import drenas from "#i18n/generated/teams/drenas.ts"
import { scope } from "#i18n/index.ts"
import { FormWindow } from "../taxonomy-parts.tsx"
import { DrenaForm } from "./form.tsx"

const t = scope(drenas, "teams.drenas.edit")

/** Le renommage d'une DRENA ; son slug est rappelé, jamais modifiable. */
export const EditDrena = ({ publicId, slug, values }: EditDrenaModel) => (
  <FormWindow
    id="drena-modal"
    home="/teams/drenas"
    form="drena-form"
    title={t(".title")}
    submit={t(".submit")}
    cancel={t(".cancel")}
    icon="check"
  >
    <DrenaForm
      action={`/teams/drenas/${publicId}`}
      method="patch"
      values={values}
      hint={t.rich("teams.drenas.form.name_hint_edit_html", { slug })}
    />
  </FormWindow>
)
