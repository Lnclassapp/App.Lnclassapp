import classroomStudents from "#i18n/generated/classroom/classroom_students.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { cx } from "#web/lib/cx.ts"
import type { StudentFileProps } from "./show.tsx"

const t = scope(classroomStudents, "classroom.classroom_students.manage")

/** Le code de récupération, et « Retirer de la classe » avec sa confirmation. `wave` : la fiche de l'enseignant. */
export function Manage({ file, wave = false }: StudentFileProps & { wave?: boolean }) {
  const { classroom, student, canRemove, removing } = file
  const name = student.displayName
  const dialog = `remove-student-${student.publicId}`
  const path = `/classrooms/${classroom.publicId}/students/${student.publicId}`
  const button = wave ? "w-full justify-start" : "w-full sm:w-auto"
  return (
    <section id="student_file_manage" aria-labelledby="student_file_manage_title" className={wave ? "" : "lg:col-start-1 lg:row-start-2"}>
      <h2
        id="student_file_manage_title"
        className={wave ? "px-4 pb-2 text-sm font-medium text-mute" : "mb-4 font-display text-xl font-medium"}
      >
        {t(".title")}
      </h2>
      <Card padding="md">
        <p className="mb-4 text-sm text-mute">{t(".issue_code_hint")}</p>
        <div className={wave ? "flex flex-col gap-2" : "flex flex-col gap-3 sm:flex-row lg:flex-wrap"}>
          <ActionForm action={`/accounts/${student.publicId}/pin-recovery-codes`} top>
            <Button type="submit" variant="secondary" icon="key" className={button}>
              {t(".issue_code")}
            </Button>
          </ActionForm>
          {canRemove && (
            <Modal
              title={t(".remove_title", { name })}
              id={dialog}
              size="sm"
              trigger={t(".remove")}
              triggerVariant="secondary"
              triggerIcon="user-minus"
              triggerClassName={cx(button, "!border-error/40 !text-error hover:!bg-error/5")}
              triggerHref={`${path}?remove=1`}
              open={removing}
              footer={
                <>
                  <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
                  <Button type="submit" form={`${dialog}-form`} variant="danger" icon="user-minus">
                    {t(".remove_confirm")}
                  </Button>
                </>
              }
            >
              <p className="text-left text-sm text-mute">{t(".remove_warning", { name })}</p>
              <ActionForm action={path} method="delete" id={`${dialog}-form`} top>
                <input type="hidden" name="origin" value="file" />
              </ActionForm>
            </Modal>
          )}
        </div>
      </Card>
    </section>
  )
}
