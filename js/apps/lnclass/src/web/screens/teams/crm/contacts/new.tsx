import type { NewContactModel } from "#contracts/teams/crm/contacts.ts"
import contacts from "#i18n/generated/teams/crm/contacts.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { ContactForm } from "./form.tsx"

const t = scope(contacts, "teams.crm.contacts.new")

export const NewContact = (model: NewContactModel) => (
  <Shell title={t(".title")}>
    <Modal
      title={t(".title")}
      id="contact-modal"
      size="md"
      open
      home={`/teams/schools/${model.schoolPublicId}`}
      documentTitle={t(".title")}
      footer={
        <>
          <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
          <Button type="submit" form="contact-form" icon="check">
            {t(".submit")}
          </Button>
        </>
      }
    >
      <ContactForm {...model} />
    </Modal>
  </Shell>
)
