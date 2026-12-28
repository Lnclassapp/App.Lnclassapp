import { z } from "zod"

export const PUSH_INTENTS = ["turn_off", "turn_on", "postpone"] as const
export type PushIntent = (typeof PUSH_INTENTS)[number]
export const PushPreferenceBody = z.object({ intent: z.unknown().optional() })

/** L'état que montre la ligne « Notifications » du profil après l'action ; null après « Plus tard », qui n'y touche pas. */
export type PushPreferenceReply = { state: "on" | "off" | null }
