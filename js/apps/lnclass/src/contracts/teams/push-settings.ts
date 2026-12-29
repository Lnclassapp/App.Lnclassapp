import type { PushMotiveKey } from "@lnclass/domain/communication/entities/push-motive"

/** Un motif et sa case ; byName, at (ISO) : qui l'a réglé et quand, null si jamais réglé ; example : le texte d'une notification. */
export type PushModeModel = { motive: PushMotiveKey; automatic: boolean; byName: string | null; at: string | null; example: string }
/** count : les élèves d'une validation, null pour un réglage ; at : ISO. */
export type PushHistoryModel = {
  kind: "approval" | "setting_on" | "setting_off"
  at: string
  byName: string
  motive: string
  count: number | null
}
/** GET /teams/notifications ; canManage : seul un admin de l'équipe change une case. */
export type PushSettingsModel = {
  modes: PushModeModel[]
  history: PushHistoryModel[]
  switchOn: boolean
  configured: boolean
  canManage: boolean
}
