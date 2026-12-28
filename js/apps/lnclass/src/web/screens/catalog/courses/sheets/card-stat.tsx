import type { SheetMedals, SheetSuccess } from "#contracts/catalog/sheets.ts"
import badges from "#i18n/generated/assessment/badges.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"

const t = scope(courses, "catalog.courses.sheets.card_stat")
const badge = scope(badges, "assessment.badges")
const TIERS = ["gold", "silver", "bronze"] as const

type CardStatProps = {
  exerciseId: string
  classroomPublicId: string
  /** null : pas assigné, il n'y a pas de suivi à ouvrir. */
  assignmentPublicId: string | null
  success: SheetSuccess
  medals: SheetMedals | null
}

/** `catalog/courses/sheets/_card_stat` : les médailles de la classe vers le suivi du devoir, sinon « n/N faits » ; jamais une couleur selon le taux. */
export function CardStat({ exerciseId, classroomPublicId, assignmentPublicId, success, medals }: CardStatProps) {
  const counts = { done: success.doneCount, total: success.presentCount }
  const shown = TIERS.flatMap((tier) => {
    const count = medals?.[tier] ?? 0
    return count > 0 ? [{ tier, count }] : []
  })
  const none = <span className="ps-xcard-none">{success.doneCount > 0 ? t(".done", counts) : t(".none")}</span>
  return (
    <div id={`sheet-stat-${exerciseId}`} className="ps-xcard-stat">
      {assignmentPublicId ? (
        <A
          href={`/classrooms/${classroomPublicId}/assignments/${assignmentPublicId}`}
          className="ps-xcard-medals"
          title={t(".follow_up", counts)}
        >
          {shown.map(({ tier, count }) => (
            <span
              key={tier}
              className="ps-xcard-medal"
              data-medal={tier}
              role="img"
              aria-label={t(".medal", { count, level: badge(`.levels.${tier}`) })}
            >
              <Icon name="medal" variant="solid" className="ps-xcard-medal-icon" />
              <span aria-hidden="true">{count}</span>
            </span>
          ))}
          {shown.length === 0 && none}
        </A>
      ) : (
        none
      )}
    </div>
  )
}
