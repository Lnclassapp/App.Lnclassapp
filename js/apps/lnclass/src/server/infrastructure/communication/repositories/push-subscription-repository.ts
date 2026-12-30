import { type DB, db, sql } from "@lnclass/db"
import { PushSubscription } from "@lnclass/domain/communication/entities/push-subscription"
import type { PushSubscriptionRepositoryPort } from "@lnclass/domain/communication/ports/push-subscription-repository-port"
import type { ExpressionOrFactory, Selectable, SqlBool } from "kysely"

type Subscriptions = ExpressionOrFactory<DB, "push_subscriptions", SqlBool>

/** Un abonnement Web Push par adresse. */
export class PushSubscriptionRepository implements PushSubscriptionRepositoryPort {
  /** Un seul ordre SQL (ON CONFLICT sur l'adresse) : deux appareils ou deux comptes en même temps ne lèvent rien, le dernier gagne. */
  async register(input: {
    userId: number
    sessionId: number | null
    endpoint: string
    p256dh: string
    auth: string
  }): Promise<PushSubscription> {
    const now = new Date()
    // updated_at est remis à jour même si rien ne change : la purge s'y fie. created_at aussi, comme en Rails.
    const values = {
      user_id: input.userId,
      session_id: input.sessionId,
      p256dh: input.p256dh,
      auth: input.auth,
      failure_count: 0,
      created_at: now,
      updated_at: now,
    }
    const row = await db()
      .insertInto("push_subscriptions")
      .values({ endpoint: input.endpoint, ...values })
      .onConflict((conflict) => conflict.column("endpoint").doUpdateSet(values))
      .returningAll()
      .executeTakeFirstOrThrow()
    return toEntity(row)
  }

  async deleteOldestBeyond({ userId, limit }: { userId: number; limit: number }): Promise<number> {
    const excess = await db()
      .selectFrom("push_subscriptions")
      .select("id")
      .where("user_id", "=", userId)
      .orderBy("updated_at", "desc")
      .orderBy("id", "desc")
      .offset(limit)
      .execute()
    if (excess.length === 0) return 0
    const ids = excess.map(({ id }) => id)
    return remove((eb) => eb("id", "in", ids))
  }

  async forUser({ userId }: { userId: number }): Promise<PushSubscription[]> {
    const rows = await db().selectFrom("push_subscriptions").selectAll().where("user_id", "=", userId).orderBy("id").execute()
    return rows.map(toEntity)
  }

  delete({ id }: { id: number }): Promise<number> {
    return remove((eb) => eb("id", "=", id))
  }

  deleteForUser({ userId }: { userId: number }): Promise<number> {
    return remove((eb) => eb("user_id", "=", userId))
  }

  async reattachSession({ fromSessionId, toSessionId }: { fromSessionId: number; toSessionId: number }): Promise<number> {
    const { numUpdatedRows } = await db()
      .updateTable("push_subscriptions")
      .set({ session_id: toSessionId })
      .where("session_id", "=", fromSessionId)
      .executeTakeFirstOrThrow()
    return Number(numUpdatedRows)
  }

  /** IS DISTINCT FROM : un abonnement sans session (NULL) part aussi. */
  deleteForUserExceptSession({ userId, sessionId }: { userId: number; sessionId: number }): Promise<number> {
    return remove((eb) => eb.and([eb("user_id", "=", userId), eb("session_id", "is distinct from", sessionId)]))
  }

  /** Un null dans la liste désigne les abonnements sans session, comme where(session_id: [nil]). */
  deleteForSessions({ sessionIds }: { sessionIds: readonly (number | null)[] }): Promise<number> {
    const ids = sessionIds.filter((id) => id !== null)
    return remove((eb) =>
      eb.or([eb("session_id", "=", eb.fn.any(eb.val(ids))), ...(ids.length < sessionIds.length ? [eb("session_id", "is", null)] : [])]),
    )
  }

  async recordSuccess({ id, at }: { id: number; at: Date }): Promise<void> {
    await db().updateTable("push_subscriptions").set({ last_success_at: at, failure_count: 0 }).where("id", "=", id).execute()
  }

  async recordFailure({ id }: { id: number }): Promise<number> {
    const row = await db()
      .updateTable("push_subscriptions")
      .set((eb) => ({ failure_count: eb("failure_count", "+", 1) }))
      .where("id", "=", id)
      .returning("failure_count")
      .executeTakeFirst()
    return row?.failure_count ?? 0
  }

  async resetFailures({ id }: { id: number }): Promise<void> {
    await db().updateTable("push_subscriptions").set({ failure_count: 0 }).where("id", "=", id).execute()
  }

  deleteStale({ before }: { before: Date }): Promise<number> {
    return remove(sql<boolean>`COALESCE(last_success_at, updated_at) < ${before}`)
  }
}

async function remove(where: Subscriptions): Promise<number> {
  const { numDeletedRows } = await db().deleteFrom("push_subscriptions").where(where).executeTakeFirstOrThrow()
  return Number(numDeletedRows)
}

const toEntity = (row: Selectable<DB["push_subscriptions"]>): PushSubscription =>
  new PushSubscription({
    id: row.id,
    userId: row.user_id,
    sessionId: row.session_id,
    endpoint: row.endpoint,
    p256dh: row.p256dh,
    auth: row.auth,
    lastSuccessAt: row.last_success_at,
    failureCount: row.failure_count,
  })
