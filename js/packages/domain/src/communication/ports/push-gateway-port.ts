import type { PushMessage } from "../entities/push-message.ts"
import type { PushSubscription } from "../entities/push-subscription.ts"

/** gone : abonnement à supprimer. */
export type PushAnswer = "delivered" | "gone" | "retry" | "not_configured"

export interface PushGatewayPort {
  /** Ne lève pas. */
  deliver(input: { subscription: PushSubscription; message: PushMessage }): Promise<PushAnswer>
}
