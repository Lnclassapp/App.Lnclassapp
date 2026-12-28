import { db, sql } from "@lnclass/db"
import type { OfflinePackDeliveryRepositoryPort } from "@lnclass/domain/assessment/ports/offline-pack-delivery-repository-port"

type Pair = { studentId: number; exerciseId: number }

export class OfflinePackDeliveryRepository implements OfflinePackDeliveryRepositoryPort {
  async record({ studentId, exerciseId, at }: Pair & { at: Date }): Promise<void> {
    const now = new Date()
    await db()
      .insertInto("offline_pack_deliveries")
      .values({
        student_id: studentId,
        exercise_id: exerciseId,
        first_delivered_at: at,
        last_delivered_at: at,
        created_at: now,
        updated_at: now,
      })
      .onConflict((conflict) =>
        conflict.columns(["student_id", "exercise_id"]).doUpdateSet((eb) => ({
          last_delivered_at: sql<Date>`GREATEST(offline_pack_deliveries.last_delivered_at, excluded.last_delivered_at)`,
          first_delivered_at: sql<Date>`LEAST(offline_pack_deliveries.first_delivered_at, excluded.first_delivered_at)`,
          updated_at: eb.ref("excluded.updated_at"),
        })),
      )
      .execute()
  }

  async firstDeliveredAt({ studentId, exerciseId }: Pair): Promise<Date | null> {
    const row = await db()
      .selectFrom("offline_pack_deliveries")
      .select("first_delivered_at")
      .where("student_id", "=", studentId)
      .where("exercise_id", "=", exerciseId)
      .executeTakeFirst()
    return row?.first_delivered_at ?? null
  }
}
