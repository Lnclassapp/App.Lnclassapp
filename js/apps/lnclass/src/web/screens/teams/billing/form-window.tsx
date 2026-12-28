import { type ReactNode, useState } from "react"
import { toSentence } from "#i18n/index.ts"
import { ActionForm, type ActionFormProps } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import type { IconName } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Refusal } from "#web/screens/billing/refusal.tsx"

type Props = {
  id: string
  title: string
  /** Le nom de la page quand la fenêtre est ouverte seule. */
  pageTitle: string | null
  submit: string
  submitting: string
  cancel: string
  icon?: IconName
  form: Pick<ActionFormProps<unknown>, "action" | "method" | "scope" | "values" | "top" | "onSuccess"> & { id: string }
  children: ReactNode
}

/** La fenêtre d'une saisie de la caisse : les champs, « Annuler » et le bouton d'envoi au pied. */
export function FormWindow({ id, title, pageTitle, submit, submitting, cancel, icon, form, children }: Props) {
  // Le bouton est hors du formulaire : la fenêtre suit elle-même l'envoi.
  const [sending, setSending] = useState(false)
  return (
    <Shell title={pageTitle} navKey="billing">
      <Modal
        title={title}
        documentTitle={title}
        id={id}
        open
        footer={
          <>
            <ModalClose variant="secondary">{cancel}</ModalClose>
            <Button type="submit" form={form.id} icon={sending ? undefined : icon} disabled={sending}>
              {sending ? submitting : submit}
            </Button>
          </>
        }
      >
        <ActionForm {...form} className="space-y-5" onSubmit={() => setSending(true)} onFailure={() => setSending(false)}>
          {({ errors }) => (
            <>
              {errors["base"] && errors["base"].length > 0 && <Refusal>{toSentence(errors["base"])}</Refusal>}
              {children}
            </>
          )}
        </ActionForm>
      </Modal>
    </Shell>
  )
}
