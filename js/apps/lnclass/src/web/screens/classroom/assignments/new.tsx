import type { AssignedReply, NewAssignmentModel } from "#contracts/classroom/assignments.ts"
import assignments from "#i18n/generated/classroom/assignments.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { WeekdayChoices, WeekdaysError } from "../session-days/weekday-choices.tsx"
import { useNextSession } from "../use-next-session.ts"
import { showUndoToast } from "./undo-toast.ts"

const t = scope(assignments, "classroom.assignments.new")

type NewProps = NewAssignmentModel & {
  /** Ouverte depuis la carte de l'exercice (card=1) : la réponse est la notification avec « Annuler ». */
  fromCard: boolean
}

/** « Quels jours voyez-vous la <classe> ? » : une fois par classe, au moment d'assigner ; sans jour coché, l'envoi est refusé. */
export function New({ classroomPublicId, classroomName, exercisePublicId, today, fromCard }: NewProps) {
  const { next, picked, change } = useNextSession(today)
  const title = t(".title", { classroom: classroomName })
  return (
    <Shell title={title}>
      <Modal
        title={title}
        documentTitle={title}
        id="session-days-modal"
        size="form"
        placement="sheet"
        open
        footer={
          <>
            <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
            <Button type="submit" form="assignment-days-form" icon="plus">
              {t(".submit")}
            </Button>
          </>
        }
      >
        <ActionForm<AssignedReply>
          action={`/classrooms/${classroomPublicId}/assignments`}
          scope="assignment"
          id="assignment-days-form"
          className="space-y-4"
          onSuccess={showUndoToast}
        >
          {({ errors: { weekdays: [error] = [] as string[] } }) => (
            <>
              <input type="hidden" name="assignment[assignable_type]" value="Exercise" autoComplete="off" />
              <input type="hidden" name="assignment[assignable_key]" value={exercisePublicId} autoComplete="off" />
              {fromCard && <input type="hidden" name="card" value="1" autoComplete="off" />}
              <p className="text-mute">{t(".context")}</p>
              <fieldset
                id="assignment_weekdays"
                className="space-y-2"
                aria-invalid={error ? "true" : undefined}
                aria-describedby={error ? "assignment_weekdays_error" : undefined}
                onChange={change}
              >
                <legend className="sr-only">{t(".legend")}</legend>
                <input type="hidden" name="assignment[weekdays][]" value="" autoComplete="off" />
                <WeekdayChoices checked={[]} prefix="assignment_weekdays" name="assignment[weekdays][]" />
                {error && (
                  <WeekdaysError id="assignment_weekdays_error" hidden={picked}>
                    {error}
                  </WeekdaysError>
                )}
              </fieldset>
              <p hidden={next === null} className="text-sm font-medium text-ink" aria-live="polite">
                {t(".next_session")} <span>{next}</span>
              </p>
            </>
          )}
        </ActionForm>
      </Modal>
    </Shell>
  )
}
