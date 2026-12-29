import type { PushSettingsModel } from "#contracts/teams/push-settings.ts"
import { PushSettingsQuery } from "#server/infrastructure/communication/queries/push-settings-query.ts"

/** Ce que lisent la page « Notifications » et la réponse au changement d'une case. */
export async function pushSettings(): Promise<Omit<PushSettingsModel, "canManage">> {
  const { modes, history, switchOn, configured } = await new PushSettingsQuery().call()
  return {
    modes: modes.map((mode) => ({ ...mode, at: mode.at?.toISOString() ?? null })),
    history: history.map((entry) => ({ ...entry, at: entry.at.toISOString() })),
    switchOn,
    configured,
  }
}
