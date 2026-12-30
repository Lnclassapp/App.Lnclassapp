import type { PushSettingsModel } from "#contracts/teams/push-settings.ts"
import texts from "#i18n/generated/teams/push_settings.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"

const t = scope(texts, "teams.push_settings.banner")

function blockingReason({ switchOn, configured, modes }: Pick<PushSettingsModel, "switchOn" | "configured" | "modes">) {
  if (!switchOn) return "switch_off"
  if (!configured) return "not_configured"
  return modes.some(({ automatic }) => automatic) ? null : "nothing_checked"
}

/** `teams/push_settings/_banner` : le premier cas qui empêche l'envoi ; rien s'il peut partir. */
export function PushBanner(model: Pick<PushSettingsModel, "switchOn" | "configured" | "modes">) {
  const reason = blockingReason(model)
  if (reason === null) return null
  return (
    <div
      id={`push_settings_${reason}`}
      role="status"
      className="flex items-start gap-3 rounded-ln border border-line bg-mist px-4 py-3 text-sm text-ink"
    >
      <Icon name="exclamation-triangle" className="size-5 shrink-0 text-warning" />
      <p>{t(`.${reason}`)}</p>
    </div>
  )
}
