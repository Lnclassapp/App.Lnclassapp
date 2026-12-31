import { db } from "@lnclass/db"
import { systemClock } from "@lnclass/domain/shared/clock"
import { notificationCount } from "./notification-count.ts"

/**
 * students, subscriptions, turnedOff : les élèves seuls, pas les enseignants abonnés.
 * sent : envois partis (delivered) ; failed : failed et gone ; un statut provisoire (retry, disabled, not_configured) ne compte pas.
 * byMotive : { motif => envois partis }, motifs sans envoi absents.
 */
export type PushUsage = {
  students: number
  subscriptions: number
  turnedOff: number
  sent: number
  failed: number
  byMotive: Record<string, number>
}

const WINDOW = 7 * 86_400_000

/** L'usage des notifications pour le pilotage de l'équipe : trois requêtes, aucun nom. */
export class PushUsageQuery {
  async call({ now = systemClock.now() }: { now?: Date } = {}): Promise<PushUsage> {
    const { students, subscriptions } = await db()
      .selectFrom("push_subscriptions")
      .innerJoin("users", "users.id", "push_subscriptions.user_id")
      .where("users.role", "=", "student")
      .select((eb) => [
        eb.fn.count<number>("push_subscriptions.user_id").distinct().as("students"),
        eb.fn.countAll<number>().as("subscriptions"),
      ])
      .executeTakeFirstOrThrow()
    const { turnedOff } = await db()
      .selectFrom("push_preferences")
      .innerJoin("users", "users.id", "push_preferences.user_id")
      .where("users.role", "=", "student")
      .where("turned_off_at", "is not", null)
      .select((eb) => eb.fn.countAll<number>().as("turnedOff"))
      .executeTakeFirstOrThrow()
    const counts = await db()
      .selectFrom("push_deliveries")
      .where("sent_at", ">=", new Date(now.getTime() - WINDOW))
      .where("sent_at", "<=", now)
      .groupBy(["motive", "status"])
      .select(["motive", "status", notificationCount().as("count")])
      .execute()
    const total = (...statuses: string[]): number =>
      counts.reduce((sum, { status, count }) => (statuses.includes(status) ? sum + count : sum), 0)
    return {
      students,
      subscriptions,
      turnedOff,
      sent: total("delivered"),
      failed: total("failed", "gone"),
      byMotive: Object.fromEntries(counts.filter(({ status }) => status === "delivered").map(({ motive, count }) => [motive, count])),
    }
  }
}
