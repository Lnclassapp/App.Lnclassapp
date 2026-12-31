import { db } from "@lnclass/db"

/** Un rappel de l'enseignant ne va jamais à un élève, ni l'inverse : chaque source dit à qui elle s'adresse. */
type Audience = "student" | "teacher"

/** Les abonnements des élèves (ou des enseignants) qui peuvent être notifiés : non anonymisés, non coupés (ADR-0146 §3.7). */
export const Subscribers = {
  /** userIds : limite aux comptes donnés (relecture avant l'envoi) ; null : tous. */
  scope(userIds: readonly number[] | null, role: Audience = "student") {
    const scope = db()
      .selectFrom("push_subscriptions")
      .innerJoin("users", "users.id", "push_subscriptions.user_id")
      .where("users.role", "=", role)
      .where("users.anonymized_at", "is", null)
      .where("push_subscriptions.user_id", "not in", (eb) =>
        eb.selectFrom("push_preferences").where("turned_off_at", "is not", null).select("user_id"),
      )
    if (userIds === null) return scope
    return userIds.length === 0 ? scope.where((eb) => eb.lit(false)) : scope.where("push_subscriptions.user_id", "in", userIds)
  },

  /** La même liste en sous-requête. */
  ids: (userIds: readonly number[] | null, role: Audience = "student") =>
    Subscribers.scope(userIds, role).select("push_subscriptions.user_id"),

  async userIds(userIds: readonly number[] | null, role: Audience = "student"): Promise<number[]> {
    const rows = await Subscribers.ids(userIds, role).distinct().execute()
    return rows.map((row) => row.user_id)
  },
}
