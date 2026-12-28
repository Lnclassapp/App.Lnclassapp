import { z } from "zod"

/** L'abonnement rendu par le navigateur (`PushSubscription.toJSON()`), envoyé tel quel : le use case juge chaque champ, même forgé. */
export const PushSubscriptionBody = z.object({ endpoint: z.unknown().optional(), keys: z.unknown().optional() })

/** La carte « Être prévenu de tes devoirs… » ; null quand le serveur ne la propose pas. */
export type PushInvitationModel = {
  /** La clé publique VAPID, faite pour être donnée au navigateur. */
  vapidKey: string
}
