import type { ReactNode } from "react"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { ContentStatusBadge } from "#web/screens/catalog/content-status-helper.ts"

type ContentWindowProps = {
  id: string
  /** Où mène l'enregistrement quand la fenêtre est ouverte seule. */
  home: string
  form: string
  title: string
  status: string
  /** À côté du statut : ce que cette fenêtre ne change pas. */
  notice: string
  submit: string
  cancel: string
  children: ReactNode
}

/** La grande fenêtre où l'équipe écrit une leçon, une notion ou un exercice : son statut, puis le formulaire. */
export const ContentWindow = ({ id, home, form, title, status, notice, submit, cancel, children }: ContentWindowProps) => (
  <Shell title={title}>
    <Modal
      title={title}
      documentTitle={title}
      id={id}
      size="lg"
      open
      home={home}
      footer={
        <>
          <ModalClose variant="secondary">{cancel}</ModalClose>
          <Button type="submit" form={form}>
            {submit}
          </Button>
        </>
      }
    >
      <p className="mb-5 flex flex-wrap items-center gap-2 text-sm text-mute">
        <ContentStatusBadge status={status} /> {notice}
      </p>
      {children}
    </Modal>
  </Shell>
)
