import type { ReactNode } from "react"
import { ActionForm, type ActionFormProps } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Button } from "#web/components/button.tsx"
import type { IconName } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"

type Props = {
  id: string
  /** Où mène l'enregistrement quand la fenêtre est ouverte seule, si la réponse ne le dit pas. */
  home?: string
  title: string
  /** Le nom de la page quand la fenêtre est ouverte seule. */
  pageTitle: string
  submit: string
  submitting: string
  cancel: string
  icon?: IconName
  form: Pick<ActionFormProps<unknown>, "action" | "method" | "scope" | "values" | "top"> & { id: string }
  children: ReactNode
}

/** La fenêtre d'une saisie de la caisse : les champs, « Annuler » et le bouton d'envoi au pied. */
export function FormWindow({ id, home, title, pageTitle, submit, submitting, cancel, icon, form, children }: Props) {
  return (
    <Shell title={pageTitle} navKey="billing">
      <Modal
        title={title}
        documentTitle={title}
        id={id}
        open
        home={home}
        footer={
          <>
            <ModalClose variant="secondary">{cancel}</ModalClose>
            <Button type="submit" form={form.id} icon={icon} data-submits-with={submitting}>
              {submit}
            </Button>
          </>
        }
      >
        <ActionForm {...form} className="space-y-5">
          <Alert />
          {children}
        </ActionForm>
      </Modal>
    </Shell>
  )
}
