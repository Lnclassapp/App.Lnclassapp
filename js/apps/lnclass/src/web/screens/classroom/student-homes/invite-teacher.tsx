import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { whatsappUrl } from "#web/lib/share.ts"

const t = scope(studentHomes, "classroom.student_homes.invite_teacher")

type Invitation = { classroom: string; school: string; link: string }
/** Le partage WhatsApp qui nomme la classe et l'établissement, avec le lien d'inscription de l'enseignant. */
export const inviteTeacherHref = (invitation: Invitation): string => whatsappUrl(t(".message", invitation))

/** « Inviter mon enseignant », sur Ma classe ; le nom lu dit WhatsApp et commence par le texte visible. */
export const InviteTeacher = (invitation: Invitation) => (
  <Button
    href={inviteTeacherHref(invitation)}
    icon="chat-bubble-left-right"
    target="_blank"
    rel="noopener"
    aria-label={t(".action_label")}
    className="mt-2"
  >
    {t(".action")}
  </Button>
)
