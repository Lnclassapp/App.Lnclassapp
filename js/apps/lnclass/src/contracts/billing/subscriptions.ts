export type AccessModel = {
  status: "beta" | "free" | "subscribed" | "blocked"
  daysLeft: number | null
  /** « 2027-07-31 » ; null pour un accès sans fin connue. */
  subscribedUntil: string | null
}
export type SubscriptionRelayPoint = { name: string; location: string; phone: string }
/** Mon abonnement ; aucun point relais n'est lu pour un abonné. */
export type SubscriptionModel = { access: AccessModel; relayPoints: SubscriptionRelayPoint[] }
