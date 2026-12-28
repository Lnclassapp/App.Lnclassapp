import { type FormEvent, useState } from "react"
import type { StudentClassroomChangeModel } from "#contracts/classroom/student-classroom-changes.ts"
import studentClassroomChanges from "#i18n/generated/classroom/student_classroom_changes.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useVisit } from "#web/lib/navigation-hooks.ts"
import { PickerAlerts } from "../picker-alerts.tsx"
import { ClassPicker } from "../student-registrations/class-picker.tsx"
import { useClassPicker } from "../use-class-picker.ts"
import { usePickerPage } from "../use-picker-page.ts"

const t = scope(studentClassroomChanges, "classroom.student_classroom_changes.new")
const CONFIRM_PATH = "/students/classroom/change/confirm"

/** « Changer de classe » : l'élève à classe active choisit sa nouvelle classe ; sa classe actuelle est marquée « Ta classe ». */
export function NewStudentClassroomChange(loaded: StudentClassroomChangeModel) {
  const { page, version } = usePickerPage(loaded)
  const { name, schoolName } = page.current
  return (
    <Shell title={t(".page_title")}>
      <div className="grid w-full max-w-160 grid-cols-1">
        <PageHeader
          title={t(".title")}
          subtitle={t(".current", { classroom: name, school: schoolName })}
          back={{ label: t(".back"), href: "/profile" }}
        />
        <ChangeForm key={version} {...page} />
      </div>
    </Shell>
  )
}

/** Rien n'est écrit ici : le formulaire mène à la confirmation, en GET. */
function ChangeForm({ linkInvalid, current, picker, errors = {} }: StudentClassroomChangeModel) {
  const cascade = useClassPicker(picker, { currentClassroomPublicId: current.publicId })
  const visit = useVisit()
  const [pending, setPending] = useState(false)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const query = new URLSearchParams()
    for (const [name, value] of new FormData(event.currentTarget)) if (typeof value === "string") query.append(name, value)
    setPending(true)
    void visit(`${CONFIRM_PATH}?${query}`).finally(() => setPending(false))
  }
  return (
    <form
      action={CONFIRM_PATH}
      method="get"
      id="student-classroom-change-form"
      className="space-y-4"
      aria-busy={pending || undefined}
      onSubmit={submit}
    >
      <PickerAlerts linkInvalid={linkInvalid && t(".link_invalid")} errors={errors} refusalId="student-classroom-change-refusal" />
      <ClassPicker
        scope="student_classroom_change"
        model={picker}
        picker={cascade}
        errors={errors}
        newPath="/students/classroom/change"
        framed
      />
      <Button
        type="submit"
        size="lg"
        full
        iconEnd="arrow-right"
        id="student-classroom-change-submit"
        disabled={cascade.submitDisabled || pending}
      >
        {t(".submit")}
      </Button>
    </form>
  )
}
