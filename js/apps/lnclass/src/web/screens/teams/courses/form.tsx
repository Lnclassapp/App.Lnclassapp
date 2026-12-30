import { Course } from "@lnclass/domain/catalog/entities/course"
import type { CourseCreated, CourseOptions, CourseValues } from "#contracts/teams/courses.ts"
import courses from "#i18n/generated/teams/courses.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { type Choice, Field } from "#web/components/field.tsx"
import { RichTextEditor } from "#web/components/rich-text-editor.tsx"

const t = scope(courses, "teams.courses.form")
const label = scope(courses, "activemodel.attributes.dtos/catalog/course_input")

type CourseFormProps = {
  action: string
  method: "post" | "patch"
  options: CourseOptions
  values?: CourseValues
  onSuccess?: (created: CourseCreated) => void
}

const choicesOf = (rows: readonly { slug: string; name: string }[]): Choice[] => rows.map(({ slug, name }) => [name, slug])

/** La fiche d'une leçon ; le contenu est un texte mis en forme, sans image ni fichier. */
export const CourseForm = ({ action, method, options, values, onSuccess }: CourseFormProps) => (
  <ActionForm
    id="course-form"
    action={action}
    method={method}
    scope="course"
    values={values ?? {}}
    onSuccess={onSuccess}
    className="space-y-5"
  >
    <Alert />
    <Field
      name="name"
      label={label(".name")}
      required
      maxLength={Course.NAME_MAX}
      autoComplete="off"
      autofocus
      placeholder={t(".name_placeholder")}
    />
    <Field name="subtitle" label={label(".subtitle")} maxLength={Course.SUBTITLE_MAX} autoComplete="off" hint={t(".subtitle_hint")} />
    <div className="grid gap-5 sm:grid-cols-3">
      <Field
        name="level_slug"
        label={label(".level_slug")}
        as="select"
        required
        prompt={t(".level_prompt")}
        choices={choicesOf(options.levels)}
      />
      <Field
        name="series_slug"
        label={label(".series_slug")}
        as="select"
        hint={t(".series_hint")}
        choices={[
          [t(".no_series"), ""],
          ...options.seriesGroups.map(({ level, series }) => ({ label: level, choices: choicesOf(series) })),
        ]}
      />
      <Field
        name="material_slug"
        label={label(".material_slug")}
        as="select"
        required
        prompt={t(".material_prompt")}
        choices={choicesOf(options.materials)}
      />
    </div>
    <RichTextEditor name="content" label={label(".content")} hint={t(".content_hint")} placeholder={t(".content_placeholder")} />
  </ActionForm>
)
