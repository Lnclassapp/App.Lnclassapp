import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { PushInvitationModel } from "#contracts/communication/push-subscriptions.ts"
import { config } from "#server/config.ts"
import { lnclassApp, userAgent } from "#server/http/client.ts"
import type { AppContext } from "#server/http/env.ts"
import { PushInvitationQuery } from "#server/infrastructure/communication/queries/push-invitation-query.ts"

/** La carte d'invitation sous un résultat, pour `<PushInvitation>` ; null pour un autre rôle, dans la coque Android ou sans clé VAPID. */
export async function pushInvitation(c: AppContext, actor: Actor, scorePercent: number): Promise<PushInvitationModel | null> {
  const vapidKey = config().push.publicKey
  if (!vapidKey || !actor.isStudent) return null
  const shell = lnclassApp(userAgent(c)) !== null
  return (await new PushInvitationQuery().show({ studentId: actor.userId, scorePercent, shell })) ? { vapidKey } : null
}
