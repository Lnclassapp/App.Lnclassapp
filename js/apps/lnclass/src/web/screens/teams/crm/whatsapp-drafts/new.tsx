import { useState } from "react"
import type { NewWhatsappDraftModel, WhatsappDraftReply } from "#contracts/teams/crm/whatsapp-drafts.ts"
import whatsappDrafts from "#i18n/generated/teams/crm/whatsapp_drafts.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useAction } from "#web/lib/use-action.ts"
import { Generation } from "../generations/generation.tsx"
import { Draft } from "./draft.tsx"

const t = scope(whatsappDrafts, "teams.crm.whatsapp_drafts.new")
const refused = scope(whatsappDrafts, "teams.crm.whatsapp_drafts.create")

/** « Message de relance » : l'assistant rédige, la personne relit, corrige et envoie elle-même. */
export function NewWhatsappDraft({ followUpPublicId, reason, configured }: NewWhatsappDraftModel) {
  const [reply, setReply] = useState<WhatsappDraftReply | null>(null)
  const { run, pending } = useAction<WhatsappDraftReply>({
    onSuccess: (received) => {
      setReply(received)
      return false
    },
  })
  const write = () => void run(`/teams/follow-ups/${followUpPublicId}/whatsapp-draft`)
  return (
    <Shell title={t(".title")}>
      <Modal
        title={t(".title")}
        id="whatsapp-draft-modal"
        size="md"
        open
        documentTitle={t(".title")}
        footer={<ModalClose variant="secondary">{t(".close")}</ModalClose>}
      >
        <div id="whatsapp_draft" className="block space-y-4">
          {!reply ? (
            <>
              <p className="text-sm text-mute">{t(".reason", { reason })}</p>
              {configured ? (
                <>
                  <p className="text-sm text-mute">{t(".intro")}</p>
                  <Button icon="sparkles" full disabled={pending} onClick={write}>
                    {t(".submit")}
                  </Button>
                </>
              ) : (
                <>
                  <Badge>{t(".not_configured")}</Badge>
                  <p className="text-sm text-mute">{t(".not_configured_hint")}</p>
                </>
              )}
            </>
          ) : "refusal" in reply ? (
            <p
              className={reply.refusal === "busy" ? "text-sm text-mute" : "text-sm text-error"}
              role={reply.refusal === "busy" ? "status" : "alert"}
            >
              {refused(`.${reply.refusal}`)}
            </p>
          ) : (
            <Generation generation={reply.generation} onRetry={write}>
              {({ publicId, kind, ready }) => kind === "whatsapp_draft" && ready && <Draft {...ready} publicId={publicId} />}
            </Generation>
          )}
        </div>
      </Modal>
    </Shell>
  )
}
