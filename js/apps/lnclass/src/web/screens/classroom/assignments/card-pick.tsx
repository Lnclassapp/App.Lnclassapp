import assignments from "#i18n/generated/classroom/assignments.ts"
import { scope } from "#i18n/index.ts"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { AssignNow, DueLine, daysPath } from "./card-assign.tsx"

const t = scope(assignments, "classroom.assignments.card_pick")

/** Une classe du niveau, pas encore assignée pour cet exercice (Target de CatalogAssignmentTargetsQuery). */
export type PickTarget = { publicId: string; name: string; needsSessionDays: boolean; nextSessionOn: string | null }

/** Hors classe, plusieurs classes du niveau : la pilule ouvre la liste (<details> natif) ; un appui sur une classe assigne tout de suite. */
export function CardPick({ exerciseId, title, classrooms }: { exerciseId: string; title: string; classrooms: readonly PickTarget[] }) {
  return (
    <details className="ps-xcard-pick" id={`pick_${exerciseId}`}>
      <summary className="ps-xcard-up" aria-label={t(".label", { title })}>
        <span className="ps-xcard-up-label">
          <Icon name="assign-up" className="ps-xcard-up-icon" />
          <span>
            {t(".assign")}
            <small>{t(".choose_class")}</small>
          </span>
        </span>
      </summary>
      <ul className="ps-xcard-pick-list">
        {classrooms.map(({ publicId, name, needsSessionDays, nextSessionOn }) => (
          <li key={publicId}>
            {needsSessionDays || nextSessionOn === null ? (
              <ModalLink href={daysPath(publicId, exerciseId)} className="ps-xcard-pick-row">
                <span>{name}</span>
                <small>{t(".choose_days")}</small>
              </ModalLink>
            ) : (
              <AssignNow classroomPublicId={publicId} exerciseId={exerciseId} className="ps-xcard-pick-row">
                <span>{name}</span>
                <DueLine date={nextSessionOn} />
              </AssignNow>
            )}
          </li>
        ))}
      </ul>
    </details>
  )
}
