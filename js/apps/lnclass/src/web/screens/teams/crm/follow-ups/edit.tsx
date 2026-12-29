import type { EditFollowUpAssigneeModel } from "#contracts/teams/crm/follow-up-assignees.ts"
import followUps from "#i18n/generated/teams/crm/follow_ups.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { AssigneeForm } from "./assignee-form.tsx"

const t = scope(followUps, "teams.crm.follow_ups.edit")

export const EditFollowUpAssignee = (model: EditFollowUpAssigneeModel) => (
  <Shell title={t(".title")}>
    <Modal
      title={t(".title")}
      id="follow-up-assignee-modal"
      size="sm"
      open
      home="/teams/follow-ups"
      documentTitle={t(".title")}
      footer={
        <>
          <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
          <Button type="submit" form="follow-up-assignee-form" icon="check">
            {t(".submit")}
          </Button>
        </>
      }
    >
      <AssigneeForm {...model} />
    </Modal>
  </Shell>
)
