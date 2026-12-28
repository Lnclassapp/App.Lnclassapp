import plans from "#i18n/generated/teams/classroom_plans.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"

const t = scope(plans, "teams.classroom_plans.undefined")

/** Les lignes non définies ne donnent aucune classe ; rien si tout est renseigné. */
export const UndefinedLines = ({ count }: { count: number }) => (
  <div id="classroom_plan_undefined">
    {count > 0 && (
      <div role="status" className="mb-4 flex items-start gap-2 rounded-ln bg-warning-soft px-4 py-3 text-sm text-ink">
        <Icon name="exclamation-triangle" variant="mini" size="sm" className="mt-0.5 shrink-0 text-warning" />
        <p>{t(".undefined", { count })}</p>
      </div>
    )}
  </div>
)
