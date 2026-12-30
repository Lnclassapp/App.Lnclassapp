import type { NewDeletionRequestModel } from "#contracts/teams/deletion-requests.ts"
import deletionRequests from "#i18n/generated/teams/deletion_requests.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { RequestedOnForm } from "./requested-on-form.tsx"

const t = scope(deletionRequests, "teams.deletion_requests.new")

/** « Enregistrer une demande de suppression » : envoyée, la fenêtre se ferme et le bloc de la fiche se relit. */
export function NewDeletionRequest({ publicId, displayName, contact, today }: NewDeletionRequestModel) {
  const title = t(".title", { name: displayName })
  return (
    <Shell title={title}>
      <Modal
        title={title}
        id="deletion-request-modal"
        size="sm"
        open
        home={contact === null ? "/teams/accounts" : `/teams/accounts?${new URLSearchParams({ contact })}`}
        documentTitle={title}
        footer={
          <>
            <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
            <Button type="submit" form="deletion-request-form" icon="inbox-arrow-down">
              {t(".submit")}
            </Button>
          </>
        }
      >
        <RequestedOnForm
          id="deletion-request-form"
          action={`/teams/accounts/${publicId}/deletion-request`}
          scope="deletion_request"
          label={t(".requested_on")}
          today={today}
        />
      </Modal>
    </Shell>
  )
}
