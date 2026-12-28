import type { ReactNode } from "react"
import archival from "#i18n/generated/shared/classroom_archival.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "./action-form.tsx"
import { Button } from "./button.tsx"
import { Dropdown, DropdownItem } from "./dropdown.tsx"
import { Modal, ModalClose } from "./modal.tsx"

const t = scope(archival, "shared.classroom_archive_menu")
const level = scope(archival, "shared.level_archive_menu")
const toggle = scope(archival, "shared.archives_toggle")

type Confirm = {
  id: string
  title: string
  cancel: string
  submit: string
  warning: string
  action: string
  method: "patch" | "post"
  children?: ReactNode
}

const ConfirmArchive = ({ id, title, cancel, submit, warning, action, method, children }: Confirm) => (
  <Modal
    id={id}
    title={title}
    size="sm"
    describedBy={`${id}-description`}
    footer={
      <>
        <ModalClose variant="secondary">{cancel}</ModalClose>
        <Button type="submit" form={`${id}-form`} variant="danger" icon="archive-box">
          {submit}
        </Button>
      </>
    }
  >
    <p id={`${id}-description`} className="text-sm text-mute">
      {warning}
    </p>
    <ActionForm id={`${id}-form`} action={action} method={method}>
      {children}
    </ActionForm>
  </Modal>
)

type ClassroomProps = {
  name: string
  publicId: string
  archived: boolean
  studentsCount: number
  teachersCount: number
  archivePath: string
  restorePath: string
  editPath: string
}

/** `shared/_classroom_archive_menu` : modifier, archiver (confirmé) ou restaurer une classe. */
export function ClassroomArchiveMenu({
  name,
  publicId,
  archived,
  studentsCount,
  teachersCount,
  archivePath,
  restorePath,
  editPath,
}: ClassroomProps) {
  const dialog = `archive-classroom-${publicId}`
  const people = t(".people", { students: t(".students", { count: studentsCount }), teachers: t(".teachers", { count: teachersCount }) })
  return (
    <div className="relative z-10">
      <Dropdown label={t(".actions", { name })} id={`classroom-menu-${publicId}`} fixed>
        {archived ? (
          <DropdownItem href={restorePath} method="patch" icon="arrow-uturn-left">
            {t(".restore")}
          </DropdownItem>
        ) : (
          <>
            <DropdownItem href={editPath} icon="pencil-square" modal>
              {t(".edit")}
            </DropdownItem>
            <DropdownItem dialog={dialog} icon="archive-box" tone="danger">
              {t(".archive")}
            </DropdownItem>
          </>
        )}
      </Dropdown>
      {!archived && (
        <ConfirmArchive
          id={dialog}
          title={t(".title", { name })}
          cancel={t(".cancel")}
          submit={t(".confirm")}
          warning={t(".warning", { people })}
          action={archivePath}
          method="patch"
        />
      )}
    </div>
  )
}

type LevelProps = { name: string; slug: string; classroomsCount: number; studentsCount: number; teachersCount: number; archivePath: string }

/** `shared/_level_archive_menu` : archiver toutes les classes d'un niveau. */
export function LevelArchiveMenu({ name, slug, classroomsCount, studentsCount, teachersCount, archivePath }: LevelProps) {
  const dialog = `archive-level-${slug}`
  const people = level(".people", {
    students: level(".students", { count: studentsCount }),
    teachers: level(".teachers", { count: teachersCount }),
  })
  return (
    <div>
      <Dropdown label={level(".actions", { name })} id={`level-menu-${slug}`} fixed>
        <DropdownItem dialog={dialog} icon="archive-box" tone="danger">
          {level(".archive")}
        </DropdownItem>
      </Dropdown>
      <ConfirmArchive
        id={dialog}
        title={level(".title", { count: classroomsCount, name })}
        cancel={level(".cancel")}
        submit={level(".confirm")}
        warning={level(".warning", { people })}
        action={archivePath}
        method="post"
      >
        <input type="hidden" name="level" value={slug} />
      </ConfirmArchive>
    </div>
  )
}

type ToggleProps = { hiddenCount: number; shown: boolean; showPath: string; hidePath: string }

/** `shared/_archives_toggle` : « Afficher les archives (n) » ou « Masquer les archives ». */
export function ArchivesToggle({ hiddenCount, shown, showPath, hidePath }: ToggleProps) {
  if (!shown && hiddenCount <= 0) return null
  return (
    <Button href={shown ? hidePath : showPath} variant="ghost" size="sm" icon={shown ? "eye-slash" : "eye"} aria-expanded={shown}>
      {shown ? toggle(".hide") : toggle(".show", { count: hiddenCount })}
    </Button>
  )
}
