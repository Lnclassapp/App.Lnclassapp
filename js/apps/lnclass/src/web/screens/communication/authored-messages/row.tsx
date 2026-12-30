import type { AuthoredMessage } from "#contracts/communication/authored-messages.ts"
import authored from "#i18n/generated/communication/authored_messages.ts"
import messages from "#i18n/generated/communication/messages.ts"
import { l, type Moment, scope } from "#i18n/index.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Badge, type BadgeTone } from "#web/components/badge.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { announcementIllustration } from "../illustrations-helper.ts"

const t = scope(authored, "communication.authored_messages.row")
const formats = scope(authored, "communication.authored_messages.formats")
const names = scope(messages, "communication")
const TONES: Readonly<Record<string, BadgeTone>> = { scheduled: "info", published: "success", withdrawn: "error" }

/** « 5 oct. », « 1ᵉʳ nov. ». */
const day = (value: Moment): string => l(value, l(value, "%-d") === "1" ? formats(".first_day") : formats(".day"))

/** « Programmée le 5 oct. à 10:00 », « Publiée le 3 oct. · jusqu'au 1ᵉʳ nov. », « Archivée le 5 oct. », ou « Brouillon ». */
export function announcementDates({ status, at, lastDay }: Pick<AuthoredMessage, "status" | "at" | "lastDay">): string {
  if (status === "draft" || at === null) return names(".statuses.draft")
  if (status === "scheduled")
    return t(".dates.scheduled", { date: formats(".day_and_time", { day: day(at), time: l(at, formats(".time")) }) })
  if (status === "published" && lastDay !== null) return t(".dates.published", { date: day(at), last_day: day(lastDay) })
  return t.dynamic(`.dates.${status}`, { date: day(at) })
}

/** `communication/authored_messages/_row` : une annonce de « Mes annonces ». */
export function AuthoredMessageRow({ row }: { row: AuthoredMessage }) {
  const { publicId, status } = row
  const recipients =
    row.audience === "classrooms"
      ? row.classroomNames.join(", ")
      : t(".recipients", {
          place: row.schoolName ?? names(".scopes.national"),
          audience: names.dynamic(`.audiences.${row.audience}`),
        })
  return (
    <li id={`my_announcement_${publicId}`} className="flex items-center gap-3 px-5 py-3 sm:px-6">
      <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-brand-soft">
        {row.illustration === null ? (
          <img src={`/announcements/${publicId}/image`} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
        ) : (
          announcementIllustration(row.illustration, { className: "size-7" })
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="size-3 shrink-0 rounded-full bg-brand-soft ring-1 ring-school/30" data-announcement-theme={row.theme}>
            <span className="sr-only">{t(".theme", { theme: names.dynamic(`.themes.${row.theme}`) })}</span>
          </span>
          <p className="truncate font-medium text-ink">{row.title}</p>
        </div>
        <p className="truncate text-sm text-mute">{t(".line", { recipients, dates: announcementDates(row) })}</p>
      </div>
      {row.pushRequested && <Icon name="bell" variant="mini" size="sm" className="text-mute" label={t(".push_requested")} />}
      <Badge tone={TONES[status] ?? "neutral"}>{names.dynamic(`.statuses.${status}`)}</Badge>
      {row.manageable && (
        <>
          <Dropdown label={t(".actions", { title: row.title })} id={`my-announcement-actions-${publicId}`}>
            <DropdownItem href={`/announcements/${publicId}/edit`} icon="pencil-square">
              {t(".edit")}
            </DropdownItem>
            <DropdownItem dialog={`archive-${publicId}`} icon="archive-box" tone="danger">
              {t(".archive")}
            </DropdownItem>
          </Dropdown>
          <Modal
            id={`archive-${publicId}`}
            title={t(".archive_title")}
            footer={
              <>
                <ModalClose>{t(".cancel")}</ModalClose>
                <ButtonTo
                  action={`/announcements/${publicId}/archive`}
                  form={{ className: "contents" }}
                  className="ui-button ui-button-md ui-button-danger"
                >
                  {t(".archive")}
                </ButtonTo>
              </>
            }
          >
            <p className="text-sm text-mute">{t(".archive_text")}</p>
          </Modal>
        </>
      )}
    </li>
  )
}
