import { Message } from "@lnclass/domain/communication/entities/message"
import { type ReactNode, useState } from "react"
import type { AnnouncementFormModel, EditedAnnouncement } from "#contracts/communication/authored-messages.ts"
import authored from "#i18n/generated/communication/authored_messages.ts"
import messages from "#i18n/generated/communication/messages.ts"
import { scope, toSentence } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Button } from "#web/components/button.tsx"
import { CheckboxGroup, RadioGroup } from "#web/components/choice-group.tsx"
import { Field, type FieldProps } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { useForm, useFormField } from "#web/lib/forms.ts"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { usePushRequest } from "#web/screens/push/use-push-request.ts"
import { announcementIllustration } from "../illustrations-helper.ts"
import { FILE_FIELD } from "../shared/file-field.ts"
import { useAudioDuration } from "../use-audio-duration.ts"
import { useCharacterCount } from "../use-character-count.ts"
import { useThemePreview } from "../use-theme-preview.ts"

const t = scope(authored, "communication.authored_messages.form")
const label = scope(authored, "activemodel.attributes.dtos/communication/message_input")
const audioErrors = scope(authored, "activemodel.errors.models.dtos/communication/message_input.attributes.audio")
const names = scope(messages, "communication")
const OPTION =
  "flex min-h-tap cursor-pointer flex-col items-center gap-1 rounded-ln border border-line bg-white p-2 text-xs font-medium " +
  "has-checked:border-brand has-checked:bg-brand-soft has-focus-visible:outline-2 has-focus-visible:outline-brand"
const NOTICE = "rounded-ln bg-info-soft p-4 text-sm text-info"

type FormProps = {
  model: AnnouncementFormModel
  /** L'annonce modifiée ; null pour une nouvelle. */
  announcement?: EditedAnnouncement | null
}

/** `communication/authored_messages/_form` : le formulaire d'annonce, page entière. */
export function AnnouncementForm({ model, announcement = null }: FormProps) {
  // Comme en Rails, un formulaire refusé revient sans ses fichiers : l'aide demande de les choisir de nouveau.
  const [refusals, setRefusals] = useState(0)
  return (
    <ActionForm
      id="announcement-form"
      action={announcement ? `/announcements/${announcement.publicId}` : "/announcements"}
      method={announcement ? "patch" : "post"}
      scope="announcement"
      values={model.values}
      encType="multipart/form-data"
      className="grid max-w-form gap-5"
      onFailure={({ errors }) => Object.keys(errors).length > 0 && setRefusals((count) => count + 1)}
    >
      <Fields model={model} announcement={announcement} refusals={refusals} />
    </ActionForm>
  )
}

function Fields({ model, announcement, refusals }: Required<FormProps> & { refusals: number }) {
  const { values, drawings, departing } = model
  const { errors } = useForm()
  const { theme, onChange: preview } = useThemePreview(values.theme)
  const published = announcement?.published ?? false
  const reselect = Object.keys(errors).length > 0 ? ` ${t(".reselect")}` : ""
  return (
    <>
      <Alert />
      {published && <div className={NOTICE}>{t(".published_notice")}</div>}
      <CountedField name="title" label={label(".title")} hint={t(".hints.title")} max={Message.TITLE_MAX} />
      <CountedField name="body" label={label(".body")} hint={t(".hints.body")} max={Message.BODY_MAX} as="textarea" rows={3} />
      <Recipients model={model} published={published} />
      <Themes onChange={preview} />
      <Illustrations drawings={drawings} theme={theme} />

      <Field
        key={`image-${refusals}`}
        name="image"
        label={label(".image")}
        type="file"
        value={undefined}
        accept="image/png,image/jpeg,image/webp"
        hint={t(".hints.image") + reselect}
        className={FILE_FIELD}
      />
      {announcement?.image && (
        <div className="flex items-center gap-3">
          <img src={`/announcements/${announcement.publicId}/image`} alt="" className="size-16 rounded-ln object-cover" />
          <Field name="remove_image" label={label(".remove_image")} as="checkbox" />
        </div>
      )}
      <AudioField key={`audio-${refusals}`} hint={t(".hints.audio") + reselect} />
      {announcement?.audio && (
        <div className="grid gap-3">
          {/* biome-ignore lint/a11y/useMediaCaption: la voix de l'auteur, dont le texte est dans l'annonce */}
          <audio controls preload="none" src={`/announcements/${announcement.publicId}/audio`} className="w-full" />
          <Field name="remove_audio" label={label(".remove_audio")} as="checkbox" />
        </div>
      )}

      {!published && (
        <div className="space-y-1.5">
          <Field name="published_at" label={label(".published_at")} as="datetime-local" hint={t(".hints.published_at")} />
          <p className="text-xs text-mute">{t(".lasts")}</p>
        </div>
      )}
      <CapNotice titles={departing} />

      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="ghost" href="/announcements/mine">
          {t(".cancel")}
        </Button>
        {!published && (
          <Button type="submit" variant="secondary" name="commit" value="draft">
            {t(".save_draft")}
          </Button>
        )}
        <Button type="submit" name="commit" value="publish">
          {t(".publish")}
        </Button>
      </div>
    </>
  )
}

type CountedFieldProps = Pick<FieldProps, "name" | "label" | "hint" | "as" | "rows"> & { max: number }
/** Le titre et le texte, avec leur compteur. */
function CountedField({ max, ...field }: CountedFieldProps) {
  const initial = useForm().values[field.name]
  const { length, tone, status, onChange } = useCharacterCount({
    max,
    initial: typeof initial === "string" ? initial : null,
    near: (left) => t(".counter.near", { count: left }),
    full: () => t(".counter.full", { max }),
  })
  return (
    <div>
      <Field {...field} required maxLength={max} onChange={onChange} />
      <p className={`mt-1 text-right text-xs tabular-nums ${tone}`}>{t(".counter.count", { count: length, max })}</p>
      <span className="sr-only" aria-live="polite">
        {status}
      </span>
    </div>
  )
}

const audiences = (keys: readonly ("all" | "students" | "teachers" | "school_admins")[]) =>
  keys.map((key) => [names(`.audiences.${key}`), key] as const)

/** Pour qui : l'équipe choisit la portée et le rôle, la direction le rôle, l'enseignant ses classes. */
function Recipients({ model, published }: { model: AnnouncementFormModel; published: boolean }) {
  const { role } = useShellUser()
  if (role === "team") return <TeamRecipients model={model} published={published} />
  if (role === "teacher")
    return (
      <CheckboxGroup
        name="classroom_public_ids"
        choices={model.classrooms}
        label={names(".audiences.classrooms")}
        hint={t(".hints.classrooms")}
        required
      />
    )
  return (
    <>
      <p className="text-sm text-mute">{t(".for_school", { school: model.schoolName ?? "" })}</p>
      <RadioGroup name="audience" label={label(".audience")} choices={audiences(["students", "teachers", "school_admins"])} required />
    </>
  )
}

function TeamRecipients({ model: { values, schoolName }, published }: { model: AnnouncementFormModel; published: boolean }) {
  const [audience, setAudience] = useState(values.audience)
  const push = usePushRequest(audience, values.push_requested)
  return (
    <>
      {schoolName === null ? (
        <>
          <input type="hidden" name="announcement[scope]" value="national" autoComplete="off" />
          <p className="text-sm text-mute">{t(".one_school")}</p>
        </>
      ) : (
        <>
          <input type="hidden" name="announcement[school_public_id]" value={values.school_public_id ?? ""} autoComplete="off" />
          <RadioGroup
            name="scope"
            label={label(".scope")}
            choices={[
              [names(".scopes.national"), "national"],
              [schoolName, "school"],
            ]}
            required
          />
        </>
      )}
      <RadioGroup
        name="audience"
        label={label(".audience")}
        choices={audiences(["all", "students", "teachers", "school_admins"])}
        columns={2}
        required
        onChange={(event) => setAudience(event.currentTarget.value)}
      />
      {/* Figée à la publication : montrée telle qu'elle a été publiée, sans suivre l'audience. */}
      <Field
        name="push_requested"
        as="checkbox"
        label={t(".push_requested.label")}
        hint={t(published ? ".push_requested.frozen_hint" : ".push_requested.hint")}
        {...(published ? { disabled: true } : push)}
      />
    </>
  )
}

/** Dix pastilles ; le choix recolore les illustrations. */
function Themes({ onChange }: { onChange: ReturnType<typeof useThemePreview>["onChange"] }) {
  const field = useFormField("theme")
  return (
    <fieldset>
      <Legend>{label(".theme")}</Legend>
      <div className="grid grid-cols-5 gap-2">
        {Message.THEMES.map((key) => (
          <label
            key={key}
            className="flex min-h-tap cursor-pointer flex-col items-center gap-1 rounded-ln p-1 text-xs font-medium has-focus-visible:outline-2 has-focus-visible:outline-brand has-checked:bg-mist has-checked:font-medium"
          >
            <input
              type="radio"
              id={`${field.id}_${key}`}
              name={field.name}
              value={key}
              defaultChecked={field.value === key}
              onChange={onChange}
              className="sr-only"
            />
            <span
              className="grid size-10 place-items-center rounded-full bg-brand-soft ring-1 ring-school/30"
              data-announcement-theme={key}
            >
              <span className="size-3 rounded-full bg-brand" />
            </span>
            <span>{names.dynamic(`.themes.${key}`)}</span>
          </label>
        ))}
      </div>
      <GroupError>{field.error}</GroupError>
    </fieldset>
  )
}

/** Les huit de base, puis les dessins de l'équipe ; la valeur d'un dessin est son public_id. */
function Illustrations({ drawings, theme }: { drawings: AnnouncementFormModel["drawings"]; theme: string | undefined }) {
  const field = useFormField("illustration")
  const options = [
    ...Message.ILLUSTRATIONS.map((key) => ({ value: key, name: names.dynamic(`.illustrations.${key}`), illustration: key })),
    ...drawings.map((drawing) => ({ value: drawing.publicId, name: drawing.name, illustration: drawing })),
  ]
  return (
    <fieldset id="announcement-illustrations" data-announcement-theme={theme}>
      <Legend>{label(".illustration")}</Legend>
      <div className="grid grid-cols-4 gap-2">
        {options.map(({ value, name, illustration }) => (
          <label key={value} className={OPTION}>
            <input
              type="radio"
              id={`${field.id}_${value.toLowerCase()}`}
              name={field.name}
              value={value}
              defaultChecked={field.value === value}
              className="peer sr-only"
            />
            {announcementIllustration(illustration, { className: "size-12" })}
            <span>{name}</span>
          </label>
        ))}
      </div>
      <GroupError>{field.error}</GroupError>
    </fieldset>
  )
}

const Legend = ({ children }: { children: ReactNode }) => <legend className="mb-1.5 block text-sm font-medium text-ink">{children}</legend>
const GroupError = ({ children }: { children: string | null }) =>
  children && (
    <p className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-error">
      <Icon name="exclamation-circle" variant="mini" size="sm" />
      {children}
    </p>
  )

/** Le navigateur lit la durée avant l'envoi ; le serveur la mesure toujours (UDR-0071 §3.8). */
function AudioField({ hint }: { hint: string }) {
  const { status, onChange } = useAudioDuration({
    max: Message.AUDIO_MAX_SECONDS + Message.AUDIO_SLACK_SECONDS,
    message: (duration) => audioErrors(".too_long", { count: Message.AUDIO_MAX_SECONDS, duration }),
  })
  return (
    <div>
      <Field
        name="audio"
        label={label(".audio")}
        type="file"
        value={undefined}
        accept="audio/mpeg,audio/mp4,.mp3,.m4a"
        hint={hint}
        onChange={onChange}
        className={FILE_FIELD}
      />
      <p className="mt-1 text-xs text-error" aria-live="polite">
        {status}
      </p>
    </div>
  )
}

/** L'encadré du plafond : toutes les annonces en ligne qu'une parution archiverait sont nommées. */
function CapNotice({ titles }: { titles: readonly string[] }) {
  const [first] = titles
  if (first === undefined) return null
  const count = Message.LIVE_CAP - 1 + titles.length
  return (
    <div id="announcement-cap-notice" role="status" className={NOTICE}>
      <p>
        {titles.length === 1
          ? t(".cap.notice", { count, title: first })
          : t(".cap.several", { count, titles: toSentence(titles.map((title) => t(".cap.quoted", { title }))) })}
      </p>
      <p className="mt-1 text-xs">{t(".cap.scheduled")}</p>
    </div>
  )
}
