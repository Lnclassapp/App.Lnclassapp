import type { StudentClassroomModel } from "#contracts/classroom/student-classrooms.ts"
import studentClassrooms from "#i18n/generated/classroom/student_classrooms.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Modal } from "#web/components/modal.tsx"
import { asset } from "#web/lib/asset.ts"
import { useBrandLogo } from "#web/lib/brand.ts"
import { whatsappUrl } from "#web/lib/share.ts"

const t = scope(studentClassrooms, "classroom.student_classrooms.invite")
const DIALOG = "student_school_qr_dialog"

type InviteProps = Pick<StudentClassroomModel, "classroomName" | "schoolName" | "school">

/** « Inviter des camarades » : la ligne ouvre le QR de l'établissement en grand et son partage WhatsApp. */
export function Invite({ classroomName, schoolName, school: { url, qr } }: InviteProps) {
  const logo = useBrandLogo()
  return (
    <ul id="student_classroom_invite" className="overflow-hidden rounded-card bg-white py-1">
      <li>
        <Modal
          title={t(".qr_dialog.title")}
          id={DIALOG}
          size="sm"
          placement="phone_full"
          describedBy={`${DIALOG}_hint`}
          opener={(open) => (
            <button
              type="button"
              id="student_school_qr_button"
              onClick={open}
              aria-haspopup="dialog"
              aria-controls={DIALOG}
              aria-label={t(".open_label", { school: schoolName })}
              className="flex min-h-tap w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left transition hover:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-ln bg-brand-soft text-brand-strong" aria-hidden="true">
                <Icon name="user-plus" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base leading-snug font-medium text-ink">{t(".title")}</span>
                <span className="block text-sm text-mute">{classroomName}</span>
              </span>
              <span className="shrink-0 text-mute" aria-hidden="true">
                <Icon name="chevron-right" variant="mini" size="sm" />
              </span>
            </button>
          )}
        >
          <div className="qr-card-pattern mx-auto flex max-w-80 flex-col gap-4 rounded-sheet bg-brand p-5">
            <div className="rounded-card bg-white p-4">
              <div
                id="student_school_qr_large"
                className="mx-auto aspect-square w-full max-w-60"
                role="img"
                aria-label={t(".qr_label", { school: schoolName })}
              >
                <svg viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges" aria-hidden="true">
                  <path d={qr.path} fill="#000" />
                </svg>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white">
                <img src={asset(logo)} alt="" className="size-6" />
              </span>
              <p className="min-w-0 truncate text-sm font-medium text-on-brand">{schoolName}</p>
            </div>
          </div>
          <p id={`${DIALOG}_hint`} className="mx-auto mt-4 max-w-80 text-center text-sm text-mute">
            {t(".qr_dialog.hint")}
          </p>
          <div className="mx-auto mt-4 max-w-80">
            <Button
              href={whatsappUrl(t(".qr_dialog.whatsapp_message", { school: schoolName, url }))}
              id="student_school_qr_whatsapp"
              icon="chat-bubble-left-right"
              full
              target="_blank"
              rel="noopener"
            >
              {t(".qr_dialog.whatsapp")}
            </Button>
          </div>
        </Modal>
      </li>
    </ul>
  )
}
