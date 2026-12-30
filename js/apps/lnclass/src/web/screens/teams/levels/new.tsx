import type { NewLevelModel } from "#contracts/teams/levels.ts"
import levels from "#i18n/generated/teams/levels.ts"
import { scope } from "#i18n/index.ts"
import { FormWindow } from "../taxonomy-parts.tsx"
import { LevelForm } from "./form.tsx"

const t = scope(levels, "teams.levels.new")

/** Un niveau à créer, la position suivante proposée. */
export const NewLevel = ({ values }: NewLevelModel) => (
  <FormWindow
    id="level-modal"
    home="/teams/levels"
    form="level-form"
    title={t(".title")}
    submit={t(".submit")}
    cancel={t(".cancel")}
    icon="plus"
  >
    <LevelForm action="/teams/levels" values={values} nameHint={t(".name_hint")} />
  </FormWindow>
)
