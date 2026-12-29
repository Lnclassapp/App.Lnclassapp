import type { SchoolConfirmationModel } from "#contracts/teams/schools.ts"
import schools from "#i18n/generated/teams/schools.ts"
import { scope } from "#i18n/index.ts"
import { SchoolConfirmation } from "./confirmation.tsx"
import { SCHOOLS_PATH } from "./schools-parts.ts"

const t = scope(schools, "teams.schools.deactivation")

export const SchoolDeactivation = ({ publicId, name }: SchoolConfirmationModel) => (
  <SchoolConfirmation
    id={`deactivate-school-${publicId}`}
    form={`deactivate-school-form-${publicId}`}
    action={`${SCHOOLS_PATH}/${publicId}/deactivate`}
    method="patch"
    title={t(".title", { name })}
    warning={t(".warning")}
    confirm={t(".confirm")}
    cancel={t(".cancel")}
    back={t(".back")}
  />
)
