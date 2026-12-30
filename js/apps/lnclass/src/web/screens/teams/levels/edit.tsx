import type { EditLevelModel } from "#contracts/teams/levels.ts"
import levels from "#i18n/generated/teams/levels.ts"
import { scope } from "#i18n/index.ts"
import { FormWindow } from "../taxonomy-parts.tsx"
import { LevelForm } from "./form.tsx"

const t = scope(levels, "teams.levels.edit")

/** Un niveau à modifier ; son code est montré, jamais modifiable. */
export const EditLevel = ({ slug, values }: EditLevelModel) => (
  <FormWindow id="level-modal" home="/teams/levels" form="level-form" title={t(".title")} submit={t(".submit")} cancel={t(".cancel")}>
    <p id="level-code" className="mb-5 flex flex-wrap items-center gap-2 rounded-ln bg-mist px-4 py-3 text-sm text-mute">
      {t(".code")} <code className="font-mono font-medium text-ink">{slug}</code> {t(".code_frozen")}
    </p>
    <LevelForm action={`/teams/levels/${slug}`} method="patch" values={values} nameHint={t(".name_hint")} />
  </FormWindow>
)
