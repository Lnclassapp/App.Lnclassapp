import followUps from "#i18n/generated/classroom/assignment_follow_ups.ts"
import { scope } from "#i18n/index.ts"
import { OutboundButton } from "#web/screens/share-helper.ts"

const t = scope(followUps, "classroom.assignment_follow_ups.progress")

/** « Relancer les 3 sur WhatsApp » : ouvre un message prêt ; l'enseignant l'envoie lui-même, Lnclass n'envoie rien. */
export const RemindButton = ({ path, count }: { path: string; count: number }) => (
  <OutboundButton path={path} id="comprehension_remind" size="sm" icon="chat-bubble-left-right" className="w-full">
    {t(".remind", { count })}
  </OutboundButton>
)
