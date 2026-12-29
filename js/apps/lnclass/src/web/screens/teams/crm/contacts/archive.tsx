import type { ArchiveContactModel } from "#contracts/teams/crm/contacts.ts"
import contacts from "#i18n/generated/teams/crm/contacts.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useFrame } from "#web/lib/frame.ts"

const t = scope(contacts, "teams.crm.contacts.archive")
const BACK = "mb-4 inline-flex min-h-tap items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline"

/** La confirmation, en fenêtre ou seule à son adresse. */
export function ArchiveContact({ schoolPublicId, publicId, fullName }: ArchiveContactModel) {
  const alone = useFrame() === null
  const form = `archive-contact-form-${publicId}`
  const title = t(".title", { name: fullName })
  return (
    <Shell title={title}>
      {alone && (
        <A href={`/teams/schools/${schoolPublicId}`} className={BACK}>
          {t(".back")}
        </A>
      )}
      <Modal
        id={`archive-contact-${publicId}`}
        size="sm"
        open
        home={`/teams/schools/${schoolPublicId}`}
        title={title}
        footer={
          <>
            <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
            <Button type="submit" form={form} variant="danger">
              {t(".confirm")}
            </Button>
          </>
        }
      >
        <ActionForm action={`/teams/schools/${schoolPublicId}/contacts/${publicId}`} method="delete" id={form}>
          <p className="text-sm text-mute">{t(".warning")}</p>
        </ActionForm>
      </Modal>
    </Shell>
  )
}
