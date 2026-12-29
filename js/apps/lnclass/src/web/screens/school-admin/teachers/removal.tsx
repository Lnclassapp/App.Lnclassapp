import type { TeacherRemovalModel } from "#contracts/school-admin/teachers.ts"
import texts from "#i18n/generated/school_admin/teachers.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useFrame } from "#web/lib/frame.ts"
import { useVisit } from "#web/lib/navigation-hooks.ts"
import { BackToTeachers, TEACHERS_PATH } from "./back-link.tsx"

const t = scope(texts, "school_admin.teachers.removal")

/** « Retirer <nom> de l'établissement ? » : en fenêtre depuis le menu ⋮ de la liste, en page à son adresse. */
export function TeacherRemoval({ publicId, firstName, name }: TeacherRemovalModel) {
  const isPage = useFrame() === null
  const visit = useVisit()
  const id = `remove-teacher-${publicId}`
  const title = t(".title", { name })
  // Seule, cette page n'existe plus une fois l'enseignant retiré : elle mène à la liste. En fenêtre, la liste se relit sur place.
  const toList = () => {
    void visit(TEACHERS_PATH)
    return false
  }
  return (
    <Shell title={title} navKey="teachers">
      {isPage && <BackToTeachers>{t(".back")}</BackToTeachers>}
      <Modal
        id={id}
        size="sm"
        open
        title={title}
        footer={
          <>
            <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
            <Button type="submit" variant="danger" icon="user-minus" form={`${id}-form`}>
              {t(".confirm")}
            </Button>
          </>
        }
      >
        <p className="text-left text-sm text-mute">{t(".body", { first_name: firstName })}</p>
        <ActionForm id={`${id}-form`} action={`${TEACHERS_PATH}/${publicId}`} method="delete" onSuccess={isPage ? toList : undefined} />
      </Modal>
    </Shell>
  )
}
