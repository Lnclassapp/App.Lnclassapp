import type { Role } from "#web/lib/shell.ts"
import { keptText, useStatus } from "#web/screens/offline/use-status.ts"
import { Icon } from "./icon.tsx"

/** `shared/offline/status_banner` : « Hors ligne » pour l'élève et l'enseignant, et la date d'une page gardée. */
export function OfflineBanner({ role }: { role: Role }) {
  const audience = role === "student" || role === "teacher" ? role : null
  const text = useStatus(audience)
  if (!audience) return null
  return (
    <div
      id="offline_status"
      hidden={text === null}
      role="status"
      data-kept={keptText(audience)}
      className="mx-gutter mt-4 mb-4 flex items-center gap-2 rounded-card bg-mist px-4 py-2 text-sm text-ink lg:mx-8"
    >
      <Icon name="signal-slash" size="sm" />
      <span>{text}</span>
    </div>
  )
}
