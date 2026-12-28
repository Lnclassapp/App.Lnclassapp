import type { DrenaDeletionModel } from "#contracts/teams/drenas.ts"
import drenas from "#i18n/generated/teams/drenas.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useFrame } from "#web/lib/frame.ts"
import { useVisit } from "#web/lib/navigation-hooks.ts"
import { useRefusal } from "../taxonomy-parts.tsx"

const t = scope(drenas, "teams.drenas.deletion")
const LIST_PATH = "/teams/drenas"

/** « Supprimer la DRENA … ? » : en fenêtre depuis le menu d'une ligne ; seule, une page avec son retour à la liste. */
export function DrenaDeletion({ publicId, name }: DrenaDeletionModel) {
  const id = `delete-drena-${publicId}`
  const title = t(".title", { name })
  const isFramed = useFrame() !== null
  const visit = useVisit()
  // Seule, cette page n'existe plus une fois la DRENA supprimée : la relire répondrait « introuvable ».
  const leave = () => {
    if (isFramed) return true
    void visit(LIST_PATH)
    return false
  }
  return (
    <Shell title={title} navKey="referential">
      {!isFramed && (
        <A
          href={LIST_PATH}
          id="back-to-drenas"
          className="mb-4 inline-flex min-h-tap items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline"
        >
          {t(".back")}
        </A>
      )}
      <Modal
        id={id}
        size="sm"
        open
        title={title}
        footer={
          <>
            <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
            <ActionForm action={`${LIST_PATH}/${publicId}`} method="delete" id={`${id}-form`} onSuccess={leave} onFailure={useRefusal(id)}>
              <Button type="submit" variant="danger" icon="trash" full>
                {t(".confirm")}
              </Button>
            </ActionForm>
          </>
        }
      >
        <p className="text-sm text-mute">{t(".body")}</p>
      </Modal>
    </Shell>
  )
}
