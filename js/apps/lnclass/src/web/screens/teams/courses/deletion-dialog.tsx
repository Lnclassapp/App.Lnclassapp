import type { CourseDeletionModel } from "#contracts/teams/courses.ts"
import courses from "#i18n/generated/teams/courses.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"

const t = scope(courses, "teams.courses.deletion")

export const deletionTitle = ({ name, refused }: CourseDeletionModel): string => (refused ? t(".refused_title") : t(".title", { name }))

type DeletionDialogProps = CourseDeletionModel & {
  /** Un élève s'est servi de la leçon depuis l'ouverture : le serveur a refusé la suppression. */
  onRefused: () => void
}

/** « Supprimer la fiche de cours … ? », ou pourquoi elle ne peut pas l'être. */
export function DeletionDialog({ onRefused, ...course }: DeletionDialogProps) {
  const { slug, name, refused } = course
  const id = `delete-course-${slug}`
  const path = `/teams/courses/${slug}`
  const footer = refused ? (
    <>
      <ModalClose variant="secondary">{t(".close")}</ModalClose>
      <Button href={`${path}/edit`} icon="pencil-square" modal>
        {t(".edit")}
      </Button>
    </>
  ) : (
    <>
      <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
      <ActionForm action={path} method="delete" id={`${id}-form`} top onFailure={({ data }) => isRefused(data) && onRefused()}>
        <Button type="submit" variant="danger" icon="trash" full>
          {t(".confirm")}
        </Button>
      </ActionForm>
    </>
  )
  return (
    // La fenêtre du refus est une autre fenêtre : elle s'ouvre et prend le focus.
    <Modal key={String(refused)} id={id} size="sm" open title={deletionTitle(course)} footer={footer}>
      <p className="text-sm text-mute">{refused ? t(".refused_body", { name }) : t(".body")}</p>
    </Modal>
  )
}

const isRefused = (data: unknown): boolean => typeof data === "object" && data !== null && "refused" in data && data.refused === true
