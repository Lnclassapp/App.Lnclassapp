import type { ClassroomSettingsModel } from "#contracts/teams/classroom-settings.ts"
import settingsTexts from "#i18n/generated/school_admin/classroom_settings.ts"
import formTexts from "#i18n/generated/shared/classroom_settings.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { ArchivedClassroom, ClassroomSettingsForm } from "#web/components/classroom-settings.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"

const t = scope(settingsTexts, "school_admin.classroom_settings.edit")
const form = scope(formTexts, "shared.classroom_settings_form")
const archived = scope(formTexts, "shared.classroom_settings")

/** « Modifier la classe », depuis la page d'un niveau. `url` : l'adresse de l'enregistrement. */
export function EditClassroomSettings({ url, ...model }: ClassroomSettingsModel & { url: string }) {
  if (model.archived)
    return (
      <Shell title={archived(".archived_title")}>
        <ArchivedClassroom />
      </Shell>
    )
  const { settings } = model
  const title = t(".title", { name: settings.name })
  return (
    <Shell title={title}>
      <Modal
        id="classroom-settings-modal"
        open
        size="sm"
        title={title}
        documentTitle={title}
        footer={
          <>
            <ModalClose variant="secondary">{form(".cancel")}</ModalClose>
            <Button type="submit" form="classroom-settings-form" icon="check" data-submits-with={form(".submitting")}>
              {form(".submit")}
            </Button>
          </>
        }
      >
        <ClassroomSettingsForm url={url} settings={settings} />
      </Modal>
    </Shell>
  )
}
