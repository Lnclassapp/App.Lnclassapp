import type { ReactNode } from "react"
import type { ClassPickerModel } from "#contracts/classroom/class-picker.ts"
import type { SchoolScope } from "#contracts/school/school-searches.ts"
import studentRegistrations from "#i18n/generated/classroom/student_registrations.ts"
import { scope as translations } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import type { Errors } from "#web/lib/api.ts"
import { LevelClassrooms } from "../../school/level-classrooms/index.tsx"
import { SchoolLevels } from "../../school/school-levels/index.tsx"
import { SchoolSearchField } from "../../school/school-searches/field.tsx"
import type { ClassPickerState } from "../use-class-picker.ts"

const t = translations(studentRegistrations, "classroom.student_registrations.class_picker")

export type ClassPickerProps = {
  scope: SchoolScope
  /** Les listes venues avec la page. */
  model: ClassPickerModel
  /** `useClassPicker(model)` du formulaire hôte, qui y lit `submitDisabled` pour son bouton. */
  picker: ClassPickerState
  errors: Errors
  /** L'adresse de la page : sans JavaScript, « Continuer » et « Chercher » y reviennent en GET. */
  newPath: string
  /** Chaque étape dans sa carte ; sinon les étapes se suivent dans la carte de l'hôte. */
  framed?: boolean
  /** Sous le champ établissement (« J'ai le code de ma classe » de l'inscription). */
  afterSchool?: ReactNode
  searchForm?: string | undefined
}

/** La cascade en trois étapes numérotées : établissement, niveau, classe. */
export function ClassPicker({ scope, model, picker, errors, newPath, framed = false, afterSchool, searchForm }: ClassPickerProps) {
  const { chosen, result } = model.search
  const next = (
    <noscript>
      <Button
        type="submit"
        variant="secondary"
        size="sm"
        iconEnd="arrow-right"
        className="mt-3"
        formAction={newPath}
        formMethod="get"
        formNoValidate
      >
        {t(".continue")}
      </Button>
    </noscript>
  )
  // L'écart suit aussi la dernière étape, comme dans Rails : ce qui vient sous la cascade en dépend.
  return (
    <div className="*:mb-4">
      <Step framed={framed} id="class-picker-step-school" number={1} legend={t(".step_school")}>
        <div className="flex min-w-0 flex-col">
          <SchoolSearchField
            scope={scope}
            search={model.search}
            error={errors.school_public_id?.[0]}
            searchForm={searchForm}
            fallbackUrl={newPath}
            labelHidden
            onPicked={picker.pickSchool}
            onCleared={picker.clearSchool}
          />
        </div>
        {(chosen || (result && result.rows.length > 0)) && next}
        {afterSchool}
      </Step>
      <Step framed={framed} id="class-picker-step-level" number={2} legend={t(".step_level")}>
        <SchoolLevels scope={scope} picker={picker} />
        <p className="hidden text-sm text-mute peer-empty:block peer-aria-busy:hidden">{t(".school_first")}</p>
        {model.levels && model.levels.length > 0 && next}
      </Step>
      <Step framed={framed} id="class-picker-step-classroom" number={3} legend={t(".step_classroom")}>
        <LevelClassrooms scope={scope} picker={picker} error={errors.classroom_public_id?.[0]} />
        <p className="hidden text-sm text-mute peer-empty:block peer-aria-busy:hidden">{t(".level_first")}</p>
      </Step>
    </div>
  )
}

type StepProps = { framed: boolean; id: string; number: number; legend: string; children: ReactNode }

function Step({ framed, id, number, legend, children }: StepProps) {
  // La carte entoure le fieldset : une légende posée sur une bordure de fieldset chevaucherait le haut de la carte.
  const Frame = framed ? Card : "div"
  return (
    <Frame>
      <fieldset id={id} className="flex min-w-0 flex-col">
        <legend className="mb-3 flex items-center gap-2 font-display text-base font-medium text-ink">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-medium text-brand-strong">
            {number}
          </span>{" "}
          {legend}
        </legend>
        {children}
      </fieldset>
    </Frame>
  )
}
