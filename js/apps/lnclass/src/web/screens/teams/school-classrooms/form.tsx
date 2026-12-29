import { Classroom } from "@lnclass/domain/classroom/entities/classroom"
import type { NewSchoolClassroomModel } from "#contracts/teams/school-classrooms.ts"
import texts from "#i18n/generated/teams/school_classrooms.ts"
import { scope, toSentence } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { type Choice, Field } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"

const t = scope(texts, "teams.school_classrooms.form")
const tLabels = scope(texts, "activemodel.attributes.dtos/classroom/classroom_input")
const choicesOf = (options: readonly { slug: string; name: string }[]) => options.map(({ slug, name }): Choice => [name, slug])

/** Les séries sont rangées sous leur niveau ; le lien de la classe est tiré à la création, jamais saisi. */
export const ClassroomForm = ({ schoolPublicId, levels, seriesGroups, maxStudents }: NewSchoolClassroomModel) => (
  <ActionForm
    id="classroom-form"
    action={`/teams/schools/${schoolPublicId}/classrooms`}
    scope="classroom"
    values={{ max_students: maxStudents }}
    className="space-y-5"
  >
    {({ errors }) => (
      <>
        {errors.base && (
          <div role="alert" className="flex items-start gap-2 rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
            <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
            <p>{toSentence(errors.base)}</p>
          </div>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            name="level_slug"
            label={tLabels(".level_slug")}
            as="select"
            required
            prompt={t(".level_prompt")}
            choices={choicesOf(levels)}
          />
          <Field
            name="series_slug"
            label={tLabels(".series_slug")}
            as="select"
            hint={t(".series_hint")}
            choices={[[t(".no_series"), ""], ...seriesGroups.map(({ level, series }) => ({ label: level, choices: choicesOf(series) }))]}
          />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            name="name"
            label={tLabels(".name")}
            required
            maxLength={Classroom.NAME_MAX}
            autoComplete="off"
            autofocus
            placeholder={t(".name_placeholder")}
            hint={t(".name_hint", { count: Classroom.NAME_MAX })}
          />
          <Field
            name="max_students"
            label={tLabels(".max_students")}
            as="number"
            required
            min={1}
            max={Classroom.MAX_STUDENTS_LIMIT}
            step={1}
            hint={t(".max_students_hint", { count: Classroom.MAX_STUDENTS_LIMIT })}
          />
        </div>
      </>
    )}
  </ActionForm>
)
