import type { StaffInvitationCreated } from "#contracts/teams/staff-invitations.ts"
import layouts from "#i18n/generated/shared/layouts.ts"
import texts from "#i18n/generated/teams/staff_invitations.ts"
import { scope } from "#i18n/index.ts"
import { CopyButton } from "#web/components/browser-buttons.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"

const t = scope(texts, "teams.staff_invitations.created")
const clipboard = scope(layouts, "shared.clipboard")

/** `teams/staff_invitations/_created` : le lien remplace le formulaire dans la fenêtre, affiché une seule fois. */
export function StaffInvitationLink({ url, contact, schoolName }: StaffInvitationCreated["created"]) {
  return (
    <Modal
      id="staff-invitation-created-modal"
      open
      title={t(".title")}
      documentTitle={t(".title")}
      footer={<ModalClose variant="secondary">{t(".close")}</ModalClose>}
    >
      <div className="space-y-4">
        <p className="text-sm text-ink">{t(".summary", { contact, school: schoolName })}</p>
        <div className="space-y-1.5">
          <label htmlFor="invitation-link" className="block text-sm font-medium text-ink">
            {t(".link")}
          </label>
          <input
            id="invitation-link"
            type="text"
            value={url}
            readOnly
            aria-describedby="invitation-link-hint"
            className="block min-h-tap w-full rounded-ln border border-line bg-mist px-4 font-mono text-sm text-ink"
          />
          <p id="invitation-link-hint" className="text-sm text-mute">
            {t(".instructions")}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <CopyButton text={url} copied={clipboard(".copied_link")} icon="link" aria-label={t(".copy_link_label")}>
              {t(".copy_link")}
            </CopyButton>
          </div>
        </div>
        <p className="flex items-start gap-2 rounded-ln bg-warning-soft px-4 py-3 text-sm text-ink">
          <Icon name="exclamation-triangle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
          {t(".once")}
        </p>
      </div>
    </Modal>
  )
}
