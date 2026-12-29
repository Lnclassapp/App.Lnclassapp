import type { EditSessionDaysModel } from "#contracts/classroom/session-days.ts"
import sessionDays from "#i18n/generated/classroom/session_days.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useNextSession } from "../use-next-session.ts"
import { WeekdayChoices, WeekdaysError } from "./weekday-choices.tsx"

const t = scope(sessionDays, "classroom.session_days.edit")

/** « Modifier les jours » : tout décocher est refusé ; les dates déjà données ne changent pas. */
export function Edit({ classroomPublicId, classroomName, weekdays, today }: EditSessionDaysModel) {
  const { next, picked, change } = useNextSession(today, weekdays)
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
        home={`/classrooms/${classroomPublicId}`}
        footer={
          <>
            <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
            <Button type="submit" form="session-days-form" icon="check">
              {t(".submit")}
            </Button>
          </>
        }
      >
        <ActionForm
          action={`/classrooms/${classroomPublicId}/session_days`}
          method="patch"
          scope="session_days"
          id="session-days-form"
          className="space-y-3"
        >
          {({ errors: { weekdays: [error] = [] as string[] } }) => (
            <>
              <p className="text-sm text-mute">{t(".intro")}</p>
              <fieldset
                id="session_days_weekdays"
                className="space-y-2"
                aria-invalid={error ? "true" : undefined}
                aria-describedby={`session_days_unchanged${error ? " session_days_weekdays_error" : ""}`}
                onChange={change}
              >
                <legend className="sr-only">{t(".legend")}</legend>
                <input type="hidden" name="session_days[weekdays][]" value="" autoComplete="off" />
                <WeekdayChoices checked={weekdays} prefix="session_days_weekdays" name="session_days[weekdays][]" />
                {error && (
                  <WeekdaysError id="session_days_weekdays_error" hidden={picked}>
                    {error}
                  </WeekdaysError>
                )}
              </fieldset>
              <p hidden={next === null} className="flex justify-between gap-3 text-sm font-medium text-ink" aria-live="polite">
                <span>{t(".next_session")}</span> <span>{next}</span>
              </p>
              <p id="session_days_unchanged" className="text-sm text-mute">
                {t(".unchanged")}
              </p>
            </>
          )}
        </ActionForm>
      </Modal>
    </Shell>
  )
}
