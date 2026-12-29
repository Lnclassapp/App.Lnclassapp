import { db } from "@lnclass/db"
import type { PushDeliveryRepositoryPort, PushDeliveryStatus } from "@lnclass/domain/communication/ports/push-delivery-repository-port"
import { addDays, type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"
import { notificationCount } from "#server/infrastructure/communication/queries/notification-count.ts"

type Delivery = { userId: number; motive: string; objectKey: string }

/** Statuts qui ferment le motif : il est parti, l'abonnement est mort, ou les trois essais sont épuisés. */
const FINAL: PushDeliveryStatus[] = ["delivered", "gone", "failed"]

/** ADR-0146 §4.1 : un envoi par élève, motif et clé d'objet. */
export class PushDeliveryRepository implements PushDeliveryRepositoryPort {
  /** Un seul ordre SQL : l'écriture remplace une ligne provisoire et laisse une ligne définitive intacte (RETURNING vide). */
  async record({ userId, motive, objectKey, status, at }: Delivery & { status: PushDeliveryStatus; at: Date }): Promise<boolean> {
    const written = await db()
      .insertInto("push_deliveries")
      .values({ user_id: userId, motive, object_key: objectKey, status, sent_at: at })
      .onConflict((conflict) =>
        conflict
          .columns(["user_id", "motive", "object_key"])
          .doUpdateSet((eb) => ({ status: eb.ref("excluded.status"), sent_at: eb.ref("excluded.sent_at") }))
          .where("push_deliveries.status", "not in", FINAL),
      )
      .returning("id")
      .executeTakeFirst()
    return written !== undefined
  }

  async isSent({ userId, motive, objectKey }: Delivery): Promise<boolean> {
    const row = await db()
      .selectFrom("push_deliveries")
      .select("id")
      .where("user_id", "=", userId)
      .where("motive", "=", motive)
      .where("object_key", "=", objectKey)
      .where("status", "in", FINAL)
      .executeTakeFirst()
    return row !== undefined
  }

  async lastSentAt({ userId, motive = null }: { userId: number; motive?: string | null }): Promise<Date | null> {
    const { last } = await delivered(userId, motive)
      .select((eb) => eb.fn.max<Date | null>("sent_at").as("last"))
      .executeTakeFirstOrThrow()
    return last
  }

  /** Le jour d'Abidjan est le jour UTC (GMT+0, sans heure d'été). */
  async sentCount({ userId, onDate, motive = null }: { userId: number; onDate: CalendarDate; motive?: string | null }): Promise<number> {
    const { count } = await delivered(userId, motive)
      .where("sent_at", ">=", startOfDay(onDate))
      .where("sent_at", "<", startOfDay(addDays(onDate, 1)))
      .select(notificationCount().as("count"))
      .executeTakeFirstOrThrow()
    return count
  }

  async findDelivered({ userId, objectKey }: { userId: number; objectKey: string }): Promise<{ id: number; motive: string } | null> {
    const row = await delivered(userId).where("object_key", "=", objectKey).select(["id", "motive"]).limit(1).executeTakeFirst()
    return row ?? null
  }

  async purgeBefore({ before }: { before: Date }): Promise<number> {
    const { numDeletedRows } = await db().deleteFrom("push_deliveries").where("sent_at", "<", before).executeTakeFirstOrThrow()
    return Number(numDeletedRows)
  }
}

const delivered = (userId: number, motive: string | null = null) =>
  db()
    .selectFrom("push_deliveries")
    .where("user_id", "=", userId)
    .where("status", "=", "delivered")
    .$if(motive !== null, (query) => query.where("motive", "=", motive))
