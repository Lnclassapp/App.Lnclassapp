import { db } from "@lnclass/db"

/** Les abonnements des élèves qui peuvent être notifiés : non anonymisés, non coupés (ADR-0146 §3.7). */
export const Subscribers = {
  /** userIds : limite aux élèves donnés (relecture avant l'envoi) ; null : tous. */
  scope(userIds: readonly number[] | null) {
    const scope = db()
      .selectFrom("push_subscriptions")
      .innerJoin("users", "users.id", "push_subscriptions.user_id")
      .where("users.anonymized_at", "is", null)
      .where("push_subscriptions.user_id", "not in", (eb) =>
        eb.selectFrom("push_preferences").where("turned_off_at", "is not", null).select("user_id"),
      )
    if (userIds === null) return scope
    return userIds.length === 0 ? scope.where((eb) => eb.lit(false)) : scope.where("push_subscriptions.user_id", "in", userIds)
  },

  /** La même liste en sous-requête. */
  ids: (userIds: readonly number[] | null) => Subscribers.scope(userIds).select("push_subscriptions.user_id"),

  async userIds(userIds: readonly number[] | null): Promise<number[]> {
    const rows = await Subscribers.ids(userIds).distinct().execute()
    return rows.map((row) => row.user_id)
  },
}
