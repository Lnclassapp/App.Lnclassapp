import type { ClassroomSettingsModel } from "#contracts/teams/classroom-settings.ts"
import texts from "#i18n/generated/teams/classroom_settings.ts"
import { scope } from "#i18n/index.ts"
import { ClassroomSettingsWindow } from "#web/components/classroom-settings.tsx"

const t = scope(texts, "teams.classroom_settings.edit")

/** « Modifier la classe », depuis la fiche d'un établissement. */
export const EditClassroomSettings = (model: ClassroomSettingsModel & { url: string; home: string }) => (
  <ClassroomSettingsWindow {...model} titleOf={(name) => t(".title", { name })} />
)
