import type { CreatedInvitation } from "#contracts/teams/invitations.ts"
import layouts from "#i18n/generated/shared/layouts.ts"
import texts from "#i18n/generated/teams/invitations.ts"
import { scope } from "#i18n/index.ts"
import { CopyButton } from "#web/components/browser-buttons.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"

const t = scope(texts, "teams.invitations.created")
const teamRoles = scope(texts, "teams.invitations.team_roles")
const clipboard = scope(layouts, "shared.clipboard")

/** `teams/invitations/_created` : le lien personnel remplace le formulaire dans la fenêtre, affiché une seule fois. */
export const InvitationLink = ({ contact, teamRole, url }: CreatedInvitation) => (
  <Modal
    id="invitation-created-modal"
    open
    title={t(".title")}
    documentTitle={t(".title")}
    footer={<ModalClose variant="secondary">{t(".close")}</ModalClose>}
  >
    <div className="space-y-4">
      <p className="text-sm text-ink">{t(".summary", { contact, team_role: teamRoles.dynamic(`.${teamRole}`) })}</p>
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
        <div className="flex flex-wrap gap-3">
          <CopyButton text={url} copied={clipboard(".copied_link")} icon="link" aria-label={t(".copy_label")}>
            {t(".copy")}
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
