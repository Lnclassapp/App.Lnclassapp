import type { ModerationRow } from "#contracts/communication/moderations.ts"
import messages from "#i18n/generated/communication/messages.ts"
import moderations from "#i18n/generated/communication/moderations.ts"
import { l, type Moment, scope } from "#i18n/index.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { useMaybeRouter } from "#web/lib/navigation-hooks.ts"
import { Card } from "../messages/card.tsx"

const t = scope(moderations, "communication.moderations.moderated_message")
const tFormats = scope(moderations, "communication.moderations.formats")
const tScopes = scope(messages, "communication.scopes")

/** « 3 oct. », « 1ᵉʳ nov. ». */
function day(value: Moment): string {
  return l(value, l(value, "%-d") === "1" ? tFormats(".first_day") : tFormats(".day"))
}
/** « Publiée le 3 oct. · jusqu'au 1ᵉʳ nov. », « Programmée le 5 oct. à 10:00 ». */
export function displayDates({ status, at, lastDay }: Pick<ModerationRow, "status" | "at" | "lastDay">): string {
  if (status !== "scheduled") return t(".dates.published", { date: day(at), last_day: day(lastDay) })
  return t(".dates.scheduled", { date: tFormats(".day_and_time", { day: day(at), time: l(at, tFormats(".time")) }) })
}

/** `communication/moderations/_moderated_message` : la carte, son établissement et ses dates, « Retirer » après confirmation. */
export function ModeratedMessage({ row, onWithdrawn }: { row: ModerationRow; onWithdrawn: (publicId: string) => void }) {
  const router = useMaybeRouter()
  const { publicId } = row.card
  const withdrawn = (): false => {
    router?.clearCache()
    onWithdrawn(publicId)
    return false
  }
  return (
    <li id={`moderated_announcement_${publicId}`}>
      <Card card={row.card} context="moderation" dismissible={false} />
      <div className="flex items-center justify-between gap-3 pt-2">
        <p className="text-sm text-mute">{t(".line", { place: row.schoolName ?? tScopes(".national"), dates: displayDates(row) })}</p>
        <Modal
          id={`withdraw-${publicId}`}
          title={t(".withdraw_title")}
          trigger={t(".withdraw")}
          triggerIcon="no-symbol"
          footer={
            <>
              <ModalClose>{t(".cancel")}</ModalClose>
              <ButtonTo
                action={`/announcements/${publicId}/withdrawal`}
                form={{ className: "contents" }}
                onSuccess={withdrawn}
                className="ui-button ui-button-md ui-button-danger"
              >
                {t(".withdraw")}
              </ButtonTo>
            </>
          }
        >
          <p className="text-sm text-mute">{t(".withdraw_text")}</p>
        </Modal>
      </div>
    </li>
  )
}
