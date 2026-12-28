import cockpit from "#i18n/generated/teams/cockpit/shared.ts"
import { scope } from "#i18n/index.ts"

const t = scope(cockpit, "teams.cockpit.empty")

/** « — » et une phrase, jamais 0 %. */
export const Empty = () => (
  <div className="rounded-card border border-line bg-white p-5 text-center">
    <p className="font-display text-4xl text-mute" aria-hidden="true">
      —
    </p>
    <p className="mt-2 text-sm text-mute">{t(".message")}</p>
  </div>
)
