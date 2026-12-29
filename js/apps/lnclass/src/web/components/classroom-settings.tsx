import type { ClassroomSettingsModel } from "#contracts/teams/classroom-settings.ts"
import settingsTexts from "#i18n/generated/shared/classroom_settings.ts"
import { scope } from "#i18n/index.ts"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { useFormField } from "#web/lib/forms.ts"
import { ActionForm } from "./action-form.tsx"
import { Alert } from "./alert.tsx"
import { Button } from "./button.tsx"
import { FIELD_INPUT, FIELD_INVALID, FIELD_VALID, Field, FieldError, RequiredMark } from "./field.tsx"
import { Modal, ModalClose } from "./modal.tsx"

const t = scope(settingsTexts, "shared.classroom_settings_form")
const archived = scope(settingsTexts, "shared.classroom_settings")
const attribute = scope(settingsTexts, "activemodel.attributes.dtos/classroom/classroom_settings_input")

type ClassroomSettings = Extract<ClassroomSettingsModel, { archived: false }>["settings"]

/** `shared/_classroom_settings_form` : la fin du nom et le plafond d'élèves ; le bouton du pied vise `classroom-settings-form`. */
const ClassroomSettingsForm = ({ url, settings }: { url: string; settings: ClassroomSettings }) => (
  <ActionForm
    id="classroom-settings-form"
    action={url}
    method="patch"
    scope="classroom_settings"
    values={{ suffix: settings.suffix, max_students: settings.maxStudents }}
    className="space-y-5"
  >
    <Alert />
    <SuffixField settings={settings} />
    <Field
      name="max_students"
      label={attribute(".max_students")}
      as="number"
      required
      min={Math.max(settings.headcount, 1)}
      max={settings.maxStudentsLimit}
      step={1}
      hint={t(".max_students_hint", { count: settings.headcount })}
    />
  </ActionForm>
)

/** Le préfixe se glisse entre le libellé et le champ, sur la même ligne. */
function SuffixField({ settings }: { settings: ClassroomSettings }) {
  const field = useFormField("suffix", { hint: true })
  return (
    <div className="space-y-1.5">
      <label htmlFor={field.id} className={cx("block text-sm font-medium text-ink", field.error && "mb-0")}>
        {t(".name")}
        <RequiredMark />
      </label>
      <div className="flex">
        <span
          id="classroom-settings-prefix"
          className="flex shrink-0 items-center rounded-l-ln border border-r-0 border-line bg-mist px-3 font-medium text-ink"
        >
          {settings.prefix}
        </span>
        <input
          type="text"
          id={field.id}
          name={field.name}
          defaultValue={String(field.value ?? "")}
          required
          maxLength={settings.suffixMax}
          autoComplete="off"
          className={cx(FIELD_INPUT, "min-h-tap min-w-0 flex-1 rounded-l-none", field.error ? FIELD_INVALID : FIELD_VALID)}
          aria-invalid={field.aria["aria-invalid"]}
          aria-describedby={`classroom-settings-prefix ${field.aria["aria-describedby"]}`}
          data-autofocus=""
        />
      </div>
      <p id={`${field.id}_hint`} className="text-sm text-mute">
        {[t(".name_hint"), settings.freeName && t(".free_name_hint", { name: settings.name })].filter(Boolean).join(" ")}
      </p>
      {field.error && <FieldError id={`${field.id}_error`}>{field.error}</FieldError>}
    </div>
  )
}

type WindowProps = ClassroomSettingsModel & {
  /** L'adresse de l'enregistrement. */
  url: string
  /** Où mène l'enregistrement quand la fenêtre est ouverte seule. */
  home: string
  titleOf: (name: string) => string
}

/** « Modifier la classe » : la même fenêtre pour l'équipe et la direction ; une classe archivée entre-temps n'a pas de saisie. */
export function ClassroomSettingsWindow({ url, home, titleOf, ...model }: WindowProps) {
  const title = model.archived ? archived(".archived_title") : titleOf(model.settings.name)
  return (
    <Shell title={title}>
      <Modal
        id="classroom-settings-modal"
        open
        home={home}
        size="sm"
        title={title}
        documentTitle={title}
        footer={
          model.archived ? (
            <ModalClose variant="secondary">{archived(".close")}</ModalClose>
          ) : (
            <>
              <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
              <Button type="submit" form="classroom-settings-form" icon="check" data-submits-with={t(".submitting")}>
                {t(".submit")}
              </Button>
            </>
          )
        }
      >
        {model.archived ? (
          <p className="text-sm text-ink">{archived(".archived")}</p>
        ) : (
          <ClassroomSettingsForm url={url} settings={model.settings} />
        )}
      </Modal>
    </Shell>
  )
}
