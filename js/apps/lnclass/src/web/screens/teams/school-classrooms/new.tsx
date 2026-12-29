import type { NewSchoolClassroomModel, SchoolClassroomCreated } from "#contracts/teams/school-classrooms.ts"
import texts from "#i18n/generated/teams/school_classrooms.ts"
import { scope } from "#i18n/index.ts"
import { CreationHome } from "../creation-home.tsx"
import { FormWindow } from "../taxonomy-parts.tsx"
import { ClassroomForm } from "./form.tsx"

const t = scope(texts, "teams.school_classrooms.new")

export const NewSchoolClassroom = (model: NewSchoolClassroomModel) => (
  <FormWindow
    id="classroom-modal"
    home={`/teams/schools/${model.schoolPublicId}`}
    form="classroom-form"
    title={t(".title")}
    submit={t(".submit")}
    cancel={t(".cancel")}
    icon="plus"
  >
    <p className="mb-5 text-sm text-mute">{t(".school_year_notice", { school: model.schoolName, year: model.schoolYear })}</p>
    <CreationHome<SchoolClassroomCreated> homeOf={({ publicId }) => `/classrooms/${publicId}`}>
      {(onSuccess) => <ClassroomForm {...model} onSuccess={onSuccess} />}
    </CreationHome>
  </FormWindow>
)
