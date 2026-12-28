import type { DrenaSchoolRow } from "#contracts/school/drena-schools.ts"
import studentRegistrations from "#i18n/generated/classroom/student_registrations.ts"
import teacherRegistrations from "#i18n/generated/identity/teacher_registrations.ts"
import { scope } from "#i18n/index.ts"
import { type Choice, Field } from "#web/components/field.tsx"
import { useForm } from "#web/lib/forms.ts"
import { PickerList } from "../picker-list.tsx"
import type { RemoteList } from "../use-remote-list.ts"

const t = scope(teacherRegistrations, "school.drena_schools.index")
const tPicker = scope(studentRegistrations, "classroom.student_registrations.class_picker")
const choicesOf = (schools: readonly DrenaSchoolRow[]) => schools.map(({ public_id, name }): Choice => [name, public_id])

/** Les établissements actifs d'une DRENA dans un formulaire d'enseignant ; la DRENA voyage avec la liste. */
export function DrenaSchools({ schools, drenaPublicId }: { schools: readonly DrenaSchoolRow[]; drenaPublicId: string | null }) {
  const sent = String(useForm().values["school_public_id"] ?? "")
  // Un établissement envoyé puis sorti de la liste laisserait le premier lycée présélectionné en silence : l'invite revient.
  const isGone = sent !== "" && !schools.some(({ public_id }) => public_id === sent)
  const none = schools.length === 0
  return (
    <div id="schools" className="block transition-opacity aria-busy:opacity-50">
      {drenaPublicId && <DrenaField value={drenaPublicId} />}
      <Field
        as="select"
        name="school_public_id"
        label={t(".label")}
        required
        choices={[...(isGone ? [[t(".prompt"), ""] as const] : []), ...choicesOf(schools)]}
        prompt={t(".prompt")}
        {...(isGone && { defaultValue: "" })}
        disabled={none}
        hint={none && (drenaPublicId ? t(".none") : t(".choose_drena_first"))}
      />
    </div>
  )
}

function DrenaField({ value }: { value: string }) {
  const { scope: prefix } = useForm()
  return <input type="hidden" name={prefix ? `${prefix}[drena_public_id]` : "drena_public_id"} value={value} autoComplete="off" />
}

/** La même liste dans la cascade de l'élève : l'établissement choisi charge ses niveaux. */
export function PickerSchools({ list, onSchool }: { list: RemoteList<readonly DrenaSchoolRow[]>; onSchool: (publicId: string) => void }) {
  return (
    <PickerList id="picker_schools" list={list} rows={list.data}>
      <Field
        as="select"
        name="school_public_id"
        label={t(".label")}
        required
        choices={choicesOf(list.data ?? [])}
        prompt={tPicker(".school_prompt")}
        onChange={(event) => onSchool(event.currentTarget.value)}
      />
    </PickerList>
  )
}
