import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button, type ButtonVariant } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useFrame } from "#web/lib/frame.ts"
import { useVisit } from "#web/lib/navigation-hooks.ts"
import { useRefusal } from "../taxonomy-parts.tsx"
import { BACK_TO_SCHOOLS, SCHOOLS_PATH } from "./schools-parts.ts"

type Props = {
  id: string
  form: string
  action: string
  method: "patch" | "delete"
  title: string
  warning: string
  confirm: string
  cancel: string
  back: string
  variant?: ButtonVariant
}

/** Une confirmation de la liste : en fenêtre depuis le menu d'une ligne ; seule, une page avec son retour à la liste. */
export function SchoolConfirmation({ id, form, action, method, title, warning, confirm, cancel, back, variant }: Props) {
  const isFramed = useFrame() !== null
  const visit = useVisit()
  // Seule, cette page n'existe plus une fois le geste fait : la relire répondrait « introuvable ».
  const leave = () => {
    if (isFramed) return true
    void visit(SCHOOLS_PATH)
    return false
  }
  return (
    <Shell title={title} navKey="schools">
      {!isFramed && (
        <A href={SCHOOLS_PATH} id="back-to-schools" className={BACK_TO_SCHOOLS}>
          {back}
        </A>
      )}
      <Modal
        id={id}
        size="sm"
        open
        title={title}
        footer={
          <>
            <ModalClose variant="secondary">{cancel}</ModalClose>
            <Button type="submit" variant={variant} form={form}>
              {confirm}
            </Button>
          </>
        }
      >
        <ActionForm action={action} method={method} id={form} onSuccess={leave} onFailure={useRefusal(id)}>
          <p className="text-sm text-mute">{warning}</p>
        </ActionForm>
      </Modal>
    </Shell>
  )
}
