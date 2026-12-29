import type { EditSchoolModel } from "#contracts/teams/schools.ts"
import schools from "#i18n/generated/teams/schools.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { SchoolForm } from "./form.tsx"
import { SCHOOLS_PATH } from "./schools-parts.ts"

const t = scope(schools, "teams.schools.edit")

export const EditSchool = (model: EditSchoolModel) => (
  <Shell title={t(".title")}>
    <Modal
      title={t(".title")}
      documentTitle={t(".title")}
      id="school-modal"
      size="lg"
      open
      home={SCHOOLS_PATH}
      footer={
        <>
          <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
          <Button type="submit" form="school-form" icon="check">
            {t(".submit")}
          </Button>
        </>
      }
    >
      <SchoolForm {...model} />
    </Modal>
  </Shell>
)
