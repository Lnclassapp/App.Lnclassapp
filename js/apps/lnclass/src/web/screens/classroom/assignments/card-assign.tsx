import type { AssignedReply } from "#contracts/classroom/assignments.ts"
import assignments from "#i18n/generated/classroom/assignments.ts"
import { l, scope } from "#i18n/index.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { showUndoToast } from "./undo-toast.ts"

const t = scope(assignments, "classroom.assignments.card_assign")

export type CardAssignProps = {
  classroomPublicId: string
  classroomName: string
  /** public_id de l'exercice. */
  exerciseId: string
  title: string
  /** public_id de l'assignation active, null si l'exercice n'est pas assigné. */
  assignmentId?: string | null
  dueOn?: string | null
  /** La prochaine séance de la classe, « AAAA-MM-JJ ». */
  nextOn?: string | null
  needsSessionDays?: boolean
  showClassroom?: boolean
}

/** La pilule « Assigner » de la carte d'un exercice, vue enseignant : un appui assigne, sans confirmation ; assignée, elle porte sa date et ✕. */
export function CardAssign(props: CardAssignProps) {
  const { classroomPublicId, classroomName, exerciseId, title, assignmentId, dueOn, nextOn, needsSessionDays, showClassroom } = props
  const label = t(".assign_label", { title, classroom: classroomName })
  return (
    <div id={`assignment_${classroomPublicId}_Exercise_${exerciseId}`} className="ps-xcard-up-wrap">
      {assignmentId ? (
        <div className="ps-xcard-up ps-xcard-up--on" role="status">
          <span className="ps-xcard-up-label">
            <Icon name="assign-up" variant="solid" className="ps-xcard-up-icon" />
            <span>
              {showClassroom ? t(".assigned_to", { classroom: classroomName }) : t(".assigned")} {dueOn && <DueLine date={dueOn} />}
            </span>
          </span>
          <ButtonTo
            action={`/assignments/${assignmentId}/archive`}
            method="patch"
            body={{ classroom_public_id: classroomPublicId, batch_sheet: "1" }}
            form={{ className: "contents" }}
            className="ps-xcard-up-x"
            aria-label={t(".remove_label", { title, classroom: classroomName })}
          >
            <Icon name="x-mark" size="sm" />
          </ButtonTo>
        </div>
      ) : needsSessionDays || !nextOn ? (
        // Sans date à écrire (aucun jour connu), on demande les jours : jamais une pilule sans sa date.
        <ModalLink href={daysPath(classroomPublicId, exerciseId)} className="ps-xcard-up" aria-label={label}>
          <span className="ps-xcard-up-label">
            <Icon name="assign-up" className="ps-xcard-up-icon" />
            <span>
              {t(".assign")}
              <small>{t(".choose_days")}</small>
            </span>
          </span>
        </ModalLink>
      ) : (
        <AssignNow classroomPublicId={classroomPublicId} exerciseId={exerciseId} className="ps-xcard-up" aria-label={label}>
          <span className="ps-xcard-up-label">
            <Icon name="assign-up" className="ps-xcard-up-icon" />
            <span>
              {t(".assign")}
              <DueLine date={nextOn} />
            </span>
          </span>
        </AssignNow>
      )}
    </div>
  )
}

/** Ouverte depuis une carte (card=1) : la réponse est la notification avec « Annuler ». */
export const daysPath = (classroomPublicId: string, exerciseId: string): string =>
  `/classrooms/${classroomPublicId}/assignments/new?assignable_key=${encodeURIComponent(exerciseId)}&card=1`

/** « pour lun. 12 oct. » */
export const DueLine = ({ date }: { date: string }) => <small>{t("classroom.assignments.card.due", { date: l(date, "due_short") })}</small>

type AssignNowProps = Pick<Parameters<typeof ButtonTo>[0], "className" | "children" | "aria-label"> & {
  classroomPublicId: string
  exerciseId: string
}
/** Le bouton qui assigne tout de suite à la prochaine séance. */
export const AssignNow = ({ classroomPublicId, exerciseId, ...button }: AssignNowProps) => (
  <ButtonTo<AssignedReply>
    {...button}
    action={`/classrooms/${classroomPublicId}/assignments`}
    body={{ assignable_type: "Exercise", assignable_key: exerciseId, card: "1" }}
    form={{ className: "contents" }}
    onSuccess={showUndoToast}
  />
)
