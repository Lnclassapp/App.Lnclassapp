import type { ReactNode } from "react"
import { Button } from "#web/components/button.tsx"
import type { IconName } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useProfileModalLayout } from "../profile-modals-helper.ts"

type ProfileWindowProps = {
  /** « profile-name » : la fenêtre `profile-name-modal`, dont le bouton envoie `profile-name-form`. */
  name: string
  title: string
  cancel: string
  submit: string
  icon: IconName
  children: ReactNode
}

/** Une fenêtre de « Mon profil », ouverte par-dessus la page ou seule à son adresse. */
export const ProfileWindow = ({ name, title, cancel, submit, icon, children }: ProfileWindowProps) => (
  <Shell title={title}>
    <Modal
      title={title}
      documentTitle={title}
      id={`${name}-modal`}
      {...useProfileModalLayout()}
      open
      home="/profile"
      footer={
        <>
          <ModalClose variant="secondary">{cancel}</ModalClose>
          <Button type="submit" form={`${name}-form`} icon={icon}>
            {submit}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  </Shell>
)
