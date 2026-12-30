import type { PrepareSheetTargets } from "#contracts/catalog/prepare-sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"

const t = scope(courses, "catalog.courses.show")

/** L'enseignant sans classe de ce niveau : où assigner n'existe pas, et la page le dit. */
export const TargetsNone = ({ targets }: { targets: PrepareSheetTargets | null }) =>
  targets?.classrooms.length === 0 && (
    <p id="assign_targets_none" className="mb-4 text-mute">
      {t(".assign_targets_none", { level: targets.scopeLabel })}
    </p>
  )
