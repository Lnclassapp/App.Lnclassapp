import drenas from "#i18n/generated/teams/drenas.ts"
import { scope } from "#i18n/index.ts"
import { FormWindow } from "../taxonomy-parts.tsx"
import { DrenaForm } from "./form.tsx"

const t = scope(drenas, "teams.drenas.new")

export const NewDrena = () => (
  <FormWindow
    id="drena-modal"
    home="/teams/drenas"
    form="drena-form"
    title={t(".title")}
    submit={t(".submit")}
    cancel={t(".cancel")}
    icon="plus"
  >
    <DrenaForm action="/teams/drenas" hint={t("teams.drenas.form.name_hint_new")} />
  </FormWindow>
)
