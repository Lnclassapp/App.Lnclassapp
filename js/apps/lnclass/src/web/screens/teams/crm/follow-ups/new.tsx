import type { NewFollowUpModel } from "#contracts/teams/crm/follow-ups.ts"
import followUps from "#i18n/generated/teams/crm/follow_ups.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { FollowUpForm } from "./form.tsx"

const t = scope(followUps, "teams.crm.follow_ups.new")

export const NewFollowUp = (model: NewFollowUpModel) => (
  <Shell title={t(".title")}>
    <Modal
      title={t(".title")}
      id="follow-up-modal"
      size="md"
      open
      home={`/teams/schools/${model.schoolPublicId}`}
      documentTitle={t(".title")}
      footer={
        <>
          <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
          <Button type="submit" form="follow-up-form" icon="check">
            {t(".submit")}
          </Button>
        </>
      }
    >
      <FollowUpForm {...model} />
    </Modal>
  </Shell>
)
