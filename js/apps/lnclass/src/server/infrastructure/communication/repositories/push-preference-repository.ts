import { db, sql } from "@lnclass/db"
import type { PushPreferenceRepositoryPort } from "@lnclass/domain/communication/ports/push-preference-repository-port"

/** Une ligne par élève : notifications coupées, invitation reportée. */
export class PushPreferenceRepository implements PushPreferenceRepositoryPort {
  async isTurnedOff({ userId }: { userId: number }): Promise<boolean> {
    const row = await preference(userId).select("id").where("turned_off_at", "is not", null).executeTakeFirst()
    return row !== undefined
  }

  turnOff({ userId, at }: { userId: number; at: Date }): Promise<void> {
    return upsert(userId, "turned_off_at", at)
  }

  /** updated_at intact, comme l'update_all de Rails. */
  async turnOn({ userId }: { userId: number }): Promise<void> {
    await db().updateTable("push_preferences").set({ turned_off_at: null }).where("user_id", "=", userId).execute()
  }

  postponeInvitation({ userId, untilTime }: { userId: number; untilTime: Date }): Promise<void> {
    return upsert(userId, "invitation_postponed_until", untilTime)
  }

  async invitationPostponedUntil({ userId }: { userId: number }): Promise<Date | null> {
    const row = await preference(userId).select("invitation_postponed_until").executeTakeFirst()
    return row?.invitation_postponed_until ?? null
  }
}

const preference = (userId: number) => db().selectFrom("push_preferences").where("user_id", "=", userId)

/** Chaque écriture ne touche que sa colonne : couper ne défait pas un report, et inversement. updated_at ne bouge que si elle change. */
async function upsert(userId: number, column: "turned_off_at" | "invitation_postponed_until", value: Date): Promise<void> {
  const now = new Date()
  const stored = sql.ref(`push_preferences.${column}`)
  await db()
    .insertInto("push_preferences")
    .values({ user_id: userId, [column]: value, created_at: now, updated_at: now })
    .onConflict((conflict) =>
      conflict.column("user_id").doUpdateSet({
        [column]: value,
        updated_at: sql<Date>`CASE WHEN ${stored} IS NOT DISTINCT FROM ${sql.ref(`excluded.${column}`)} THEN push_preferences.updated_at ELSE excluded.updated_at END`,
      }),
    )
    .execute()
}
