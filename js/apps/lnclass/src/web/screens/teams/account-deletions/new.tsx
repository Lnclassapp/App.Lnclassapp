import type { AccountDeleted, NewAccountDeletionModel } from "#contracts/teams/account-deletions.ts"
import accountDeletions from "#i18n/generated/teams/account_deletions.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useFrame } from "#web/lib/frame.ts"
import { useVisit } from "#web/lib/navigation-hooks.ts"
import { RequestedOnForm } from "../deletion-requests/requested-on-form.tsx"
import { announceDeletion } from "./deleted-account.ts"

const t = scope(accountDeletions, "teams.account_deletions.new")
const field = scope(accountDeletions, "activemodel.attributes.dtos/identity/deletion_request_input")

/** « Supprimer le compte » d'un élève : ce qui est effacé, et la date de la demande reçue par le support. */
export function NewAccountDeletion({ publicId, displayName, requestedOn }: NewAccountDeletionModel) {
  const title = t(".title", { name: displayName })
  const frame = useFrame()
  const visit = useVisit()
  const deleted = (data: AccountDeleted) => {
    announceDeletion(data.requestedOn)
    if (frame) return true
    // Adresse ouverte seule : le compte n'existe plus, cette page non plus.
    void visit("/teams/accounts")
    return false
  }
  return (
    <Shell title={title}>
      <Modal
        title={title}
        id="account-deletion-modal"
        size="sm"
        open
        documentTitle={title}
        footer={
          <>
            <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
            <Button type="submit" form="account-deletion-form" variant="danger" icon="trash">
              {t(".submit")}
            </Button>
          </>
        }
      >
        <div className="mb-5 space-y-2 text-sm text-mute">
          <p>{t(".erased")}</p>
          <p>{t(".kept")}</p>
        </div>
        <RequestedOnForm<AccountDeleted>
          id="account-deletion-form"
          action={`/teams/accounts/${publicId}/deletion`}
          scope="account_deletion"
          values={{ requested_on: requestedOn }}
          label={field(".requested_on")}
          hint={t(".requested_on_hint")}
          onSuccess={deleted}
        />
      </Modal>
    </Shell>
  )
}
