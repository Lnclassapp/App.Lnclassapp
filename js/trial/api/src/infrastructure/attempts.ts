import { sql } from "kysely"
import type { AttemptLimiter } from "../domain/ports.ts"
import type { Db } from "./database.ts"
import { deriveKey, hmac } from "./keys.ts"

export function attemptLimiter(db: Db, secret: string): AttemptLimiter {
  const secretKey = deriveKey(secret, "attempts")
  const digest = (key: string) => hmac(secretKey, key).toString("hex")
  return {
    async hit(key, limit, windowMs, now) {
      const cutoff = new Date(now.getTime() - windowMs)
      const over = sql<boolean>`attempts.window_started_at <= ${cutoff}`
      const row = await db
        .insertInto("attempts")
        .values({ key: digest(key), count: 1, window_started_at: now })
        .onConflict((conflict) =>
          conflict.column("key").doUpdateSet({
            count: sql`CASE WHEN ${over} THEN 1 ELSE attempts.count + 1 END`,
            window_started_at: sql`CASE WHEN ${over} THEN ${now} ELSE attempts.window_started_at END`,
          }),
        )
        .returning("count")
        .executeTakeFirstOrThrow()
      return row.count <= limit
    },
    async forget(key) {
      await db.deleteFrom("attempts").where("key", "=", digest(key)).execute()
    },
    async giveBack(key) {
      await db
        .updateTable("attempts")
        .set({ count: sql`attempts.count - 1` })
        .where("key", "=", digest(key))
        .where("count", ">", 0)
        .execute()
    },
  }
}
