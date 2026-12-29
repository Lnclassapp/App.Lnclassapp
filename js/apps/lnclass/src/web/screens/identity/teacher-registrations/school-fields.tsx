import type { FormErrors } from "#contracts/classroom/class-picker.ts"
import type { SchoolSearchModel } from "#contracts/school/school-searches.ts"
import { SchoolSearchField, schoolError } from "../../school/school-searches/field.tsx"

export const SEARCH_FORM = "teacher-signup-school"

/** L'établissement cherché en tapant ; la DRENA, déduite, ne se demande plus. */
export const SchoolFields = ({ search, errors }: { search: SchoolSearchModel; errors: FormErrors }) => (
  <div className="flex min-w-0 flex-col">
    <SchoolSearchField scope="teacher_registration" search={search} error={schoolError(errors)} searchForm={SEARCH_FORM} labelHidden />
  </div>
)
