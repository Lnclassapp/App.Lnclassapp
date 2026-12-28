import type { ClassroomModel } from "#contracts/classroom/classrooms.ts"
import { date } from "#i18n/generated/_dates.ts"
import classrooms from "#i18n/generated/classroom/classrooms.ts"
import { scope, toSentence } from "#i18n/index.ts"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { CHANGE_LINK_DIALOG, Link } from "./link.tsx"

const t = scope(classrooms, "classroom.classrooms.menu")
const linkText = scope(classrooms, "classroom.classrooms.link")

/** « lundi, mercredi et jeudi ». */
export const dayNames = (days: readonly number[]): string => toSentence(days.map((day) => date.day_names[day] ?? ""))

/** Le seul ⋮ de l'écran : inscrire des élèves, ou changer le lien d'une classe encore vide ; les jours de séance de l'enseignant. */
export function Menu({ classroom }: { classroom: ClassroomModel }) {
  const { publicId, link, sessionDays, studentsCount } = classroom
  if (!link && !sessionDays) return null
  const invite = studentsCount > 0 ? link : null
  return (
    <>
      <Dropdown label={t(".label")} id="classroom-menu" fixed>
        {invite && (
          <DropdownItem
            dialog="classroom-invite"
            icon="user-plus"
            detail={[...(invite.joinCode ? [t(".code", { code: invite.joinCode })] : []), t(".invite_ways")].join(" · ")}
          >
            {t(".invite")}
          </DropdownItem>
        )}
        {link && !invite && (
          <DropdownItem dialog={CHANGE_LINK_DIALOG} icon="arrow-path">
            {linkText(".change")}
          </DropdownItem>
        )}
        {sessionDays && (
          <DropdownItem
            href={`/classrooms/${publicId}/session_days/edit`}
            icon="calendar-days"
            modal
            detail={sessionDays.length > 0 ? dayNames(sessionDays) : t(".session_days_unset")}
          >
            {t(".session_days")}
          </DropdownItem>
        )}
      </Dropdown>
      {invite && (
        <Modal title={t(".invite")} id="classroom-invite" size="md" footer={<ModalClose variant="secondary">{t(".close")}</ModalClose>}>
          <Link classroom={invite} />
        </Modal>
      )}
    </>
  )
}
