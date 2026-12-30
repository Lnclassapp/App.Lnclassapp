import type { InteractionFormModel } from "#contracts/teams/crm/dictations.ts"
import interactions from "#i18n/generated/teams/crm/interactions.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { InteractionForm } from "./form.tsx"

const t = scope(interactions, "teams.crm.interactions.new")

export const NewInteraction = (model: InteractionFormModel) => (
  <Shell title={t(".title")}>
    <Modal
      title={t(".title")}
      id="interaction-modal"
      size="lg"
      open
      home={`/teams/schools/${model.schoolPublicId}`}
      documentTitle={t(".title")}
      footer={
        <>
          <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
          <Button type="submit" form="interaction-form" icon="pencil-square">
            {t(".submit")}
          </Button>
        </>
      }
    >
      <InteractionForm {...model} />
    </Modal>
  </Shell>
)
