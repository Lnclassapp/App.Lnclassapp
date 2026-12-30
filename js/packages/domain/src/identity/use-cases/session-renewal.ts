import type { PushSubscriptionRepositoryPort } from "../../communication/ports/push-subscription-repository-port.ts"
import type { SessionState } from "../entities/session-state.ts"
import type { SessionRepositoryPort } from "../ports/session-repository-port.ts"
import { openSession, type SessionOrigin } from "./open-session.ts"

type Dependencies = { sessions: SessionRepositoryPort; pushSubscriptions: PushSubscriptionRepositoryPort; digestKey: string | Uint8Array }

/**
 * Après un changement de numéro ou de PIN, une nouvelle session remplace toutes les autres, celle en cours comprise ; le
 * second facteur vérifié le reste. → le jeton en clair, que l'API pose dans le cookie.
 */
export async function renewSession(
  { sessions, pushSubscriptions, digestKey }: Dependencies,
  { userId, session, origin, now }: { userId: number; session: SessionState; origin: SessionOrigin; now: Date },
): Promise<string> {
  const { id, token } = await openSession({ sessions, digestKey }, { userId, origin, now })
  if (session.isVerified) await sessions.markSecondFactorVerified({ id, at: now })
  // L'abonnement du navigateur en cours suit la nouvelle session, tous les autres sont supprimés (sessions expirées comprises).
  // Avant la fermeture des sessions : leur suppression détacherait seulement les abonnements (SET NULL).
  await pushSubscriptions.reattachSession({ fromSessionId: session.id, toSessionId: id })
  await pushSubscriptions.deleteForUserExceptSession({ userId, sessionId: id })
  await sessions.destroyAllExcept({ userId, keepId: id })
  return token
}
