import type { ClassroomSettingsModel } from "#contracts/teams/classroom-settings.ts"
import texts from "#i18n/generated/school_admin/classroom_settings.ts"
import { scope } from "#i18n/index.ts"
import { ClassroomSettingsWindow } from "#web/components/classroom-settings.tsx"

const t = scope(texts, "school_admin.classroom_settings.edit")

/** « Modifier la classe », depuis la page d'un niveau. */
export const EditClassroomSettings = (model: ClassroomSettingsModel & { url: string }) => (
  <ClassroomSettingsWindow {...model} home={`/school-admin/levels/${model.levelSlug}`} titleOf={(name) => t(".title", { name })} />
)
