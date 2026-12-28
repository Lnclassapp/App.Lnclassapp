import type { PushSubscription } from "../entities/push-subscription.ts"

/** Une suppression rend le nombre de lignes supprimées. */
export interface PushSubscriptionRepositoryPort {
  /** Une adresse déjà connue change de propriétaire (dernier compte connecté). */
  register(input: { userId: number; sessionId: number | null; endpoint: string; p256dh: string; auth: string }): Promise<PushSubscription>
  /** Garde les limit abonnements les plus récemment enregistrés de l'élève, supprime les autres. */
  deleteOldestBeyond(input: { userId: number; limit: number }): Promise<number>
  forUser(input: { userId: number }): Promise<PushSubscription[]>
  /** Idempotent. */
  delete(input: { id: number }): Promise<number>
  deleteForUser(input: { userId: number }): Promise<number>
  /** → nombre rattaché. */
  reattachSession(input: { fromSessionId: number; toSessionId: number }): Promise<number>
  /** Tous les abonnements de l'élève sauf ceux de la session, session_id NULL compris. */
  deleteForUserExceptSession(input: { userId: number; sessionId: number }): Promise<number>
  deleteForSessions(input: { sessionIds: readonly (number | null)[] }): Promise<number>
  recordSuccess(input: { id: number; at: Date }): Promise<void>
  /** → le nouveau nombre d'échecs. */
  recordFailure(input: { id: number }): Promise<number>
  /** Remet le compteur d'échecs à zéro (l'envoi abandonné ne compte plus pour le motif suivant). */
  resetFailures(input: { id: number }): Promise<void>
  /** Sans envoi réussi depuis before, ni enregistré depuis (updated_at, remis à jour par register). */
  deleteStale(input: { before: Date }): Promise<number>
}
