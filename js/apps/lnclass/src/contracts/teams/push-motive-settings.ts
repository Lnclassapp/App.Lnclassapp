import { z } from "zod"
import type { PushHistoryModel, PushModeModel } from "./push-settings.ts"

/** PATCH /teams/notifications/motives/:motive ; un tableau ou un objet forgé décoche. */
export const PushMotiveSettingBody = z.object({ automatic: z.unknown().optional() })

/** 200 : la ligne et l'historique relus. 403, 422 : la ligne revient à l'état du serveur (absente si le motif est inconnu), l'historique ne bouge pas. */
export type PushMotiveSettingReply = {
  mode?: PushModeModel
  history?: PushHistoryModel[]
  flash: { kind: "notice" | "alert"; message: string }
}
