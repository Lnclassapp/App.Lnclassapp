import classrooms from "#i18n/generated/classroom/classrooms.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"

const t = scope(classrooms, "classroom.classrooms.roster")
type RosterTitleProps = { count: number; newCount: number }

/** Le titre de la liste des élèves, chez la direction : l'effectif et les nouveaux ; il reçoit le focus après un retrait. */
export const RosterTitle = ({ count, newCount }: RosterTitleProps) => (
  <h2
    id="classroom_roster_title"
    tabIndex={-1}
    className="mb-4 flex flex-wrap items-center gap-2 font-display text-xl font-medium focus:outline-none"
  >
    {t(".title", { count })}
    {newCount > 0 && <Badge tone="brand">{t(".new_count", { count: newCount })}</Badge>}
  </h2>
)

/** Le même titre sur la page de la classe, au style des groupes. */
export const RosterLabel = ({ count, newCount }: RosterTitleProps) => (
  <h2 id="classroom_roster_title" tabIndex={-1} className="px-4 pb-2 text-sm font-medium text-mute focus:outline-none">
    {t(".title", { count })}
    {newCount > 0 && ` · ${t(".new_count", { count: newCount })}`}
  </h2>
)
