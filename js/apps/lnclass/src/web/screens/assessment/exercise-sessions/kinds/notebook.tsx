import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"

const t = scope(messages, "assessment.exercise_sessions.kinds.notebook")

/** Travail sur le cahier : aucun champ, rien n'est envoyé ni noté. */
export const Notebook = () => (
  <p className="flex items-center gap-1.5 text-sm text-mute">
    <Icon name="pencil" variant="mini" size="sm" />
    {t(".to_do")}
  </p>
)
