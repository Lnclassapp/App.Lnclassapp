import type { SchoolConfirmationModel } from "#contracts/teams/schools.ts"
import schools from "#i18n/generated/teams/schools.ts"
import { scope } from "#i18n/index.ts"
import { SchoolConfirmation } from "./confirmation.tsx"
import { SCHOOLS_PATH } from "./schools-parts.ts"

const t = scope(schools, "teams.schools.deletion")

export const SchoolDeletion = ({ publicId, name }: SchoolConfirmationModel) => (
  <SchoolConfirmation
    id={`delete-school-${publicId}`}
    form={`delete-school-form-${publicId}`}
    action={`${SCHOOLS_PATH}/${publicId}`}
    method="delete"
    title={t(".title", { name })}
    warning={t(".warning")}
    confirm={t(".confirm")}
    cancel={t(".cancel")}
    back={t(".back")}
    variant="danger"
  />
)
