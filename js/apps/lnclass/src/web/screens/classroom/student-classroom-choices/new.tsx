import type { StudentClassroomChoiceModel } from "#contracts/classroom/student-classroom-choices.ts"
import studentClassroomChoices from "#i18n/generated/classroom/student_classroom_choices.ts"
import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Field } from "#web/components/field.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import type { ActionOptions } from "#web/lib/use-action.ts"
import { PickerAlerts } from "../picker-alerts.tsx"
import { ClassPicker } from "../student-registrations/class-picker.tsx"
import { useClassPicker } from "../use-class-picker.ts"
import { usePickerPage } from "../use-picker-page.ts"

const t = scope(studentClassroomChoices, "classroom.student_classroom_choices.new")
const tCode = scope(studentHomes, "classroom.student_homes.no_classroom")
const SCOPE = "student_classroom_choice"
const ACTION = "/students/classroom"

/** « Choisis ta classe » : l'élève sans classe active choisit la sienne, sa dernière école déjà choisie. */
export function NewStudentClassroomChoice(loaded: StudentClassroomChoiceModel) {
  const { page, version, show } = usePickerPage(loaded)
  return (
    <Shell title={t(".page_title")}>
      <div className="grid w-full max-w-160 grid-cols-1">
        <PageHeader title={t(".title")} />
        <Forms key={version} {...page} onFailure={show} />
      </div>
    </Shell>
  )
}

type FormsProps = StudentClassroomChoiceModel & Required<Pick<ActionOptions<unknown>, "onFailure">>

function Forms({ linkInvalid, joinCode, picker, errors = {}, onFailure }: FormsProps) {
  const cascade = useClassPicker(picker)
  return (
    <>
      {/* Un code refusé revient dans son propre formulaire : choisir une classe dans la liste ne renvoie jamais le code. */}
      {(joinCode || errors["join_code"]) && (
        <ActionForm
          action={ACTION}
          scope={SCOPE}
          values={{ join_code: joinCode }}
          id="student-classroom-code-form"
          className="mb-6 space-y-3"
          onFailure={onFailure}
        >
          <Field
            name="join_code"
            label={tCode(".code")}
            hint={tCode(".hint")}
            error={errors["join_code"]?.[0] ?? null}
            required
            maxLength={6}
            autoComplete="off"
            inputMode="text"
            autoCapitalize="characters"
            spellCheck={false}
            className="font-mono uppercase tracking-widest"
          />
          <Button type="submit" full iconEnd="arrow-right">
            {tCode(".submit")}
          </Button>
        </ActionForm>
      )}
      <ActionForm action={ACTION} scope={SCOPE} id="student-classroom-choice-form" className="space-y-4" onFailure={onFailure}>
        <PickerAlerts linkInvalid={linkInvalid && t(".link_invalid")} errors={errors} refusalId="student-classroom-choice-refusal" />
        <ClassPicker scope={SCOPE} model={picker} picker={cascade} errors={errors} newPath="/students/classroom/new" framed />
        <Button type="submit" size="lg" full iconEnd="arrow-right" id="student-classroom-choice-submit" disabled={cascade.submitDisabled}>
          {t(".submit")}
        </Button>
      </ActionForm>
    </>
  )
}
