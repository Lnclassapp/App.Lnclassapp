import { randomBytes } from "node:crypto"
import type { Student } from "@lnclass/trial-contract"
import { DAY_MS } from "../domain/copy-window.ts"
import type { Db } from "./database.ts"
import { deriveKey, hmac } from "./keys.ts"

export const SESSION_IDLE_MS = 30 * DAY_MS
// Une écriture par heure au plus : l'échéance glisse sans qu'une simple lecture écrive en base à chaque fois.
const TOUCH_EVERY_MS = 3600 * 1000

export function sessionRepository(db: Db, secret: string) {
  const key = deriveKey(secret, "session")
  return {
    async open(studentId: string, now: Date): Promise<string> {
      const token = randomBytes(32).toString("base64url")
      const row = { token_digest: hmac(key, token), student_public_id: studentId, created_at: now, last_used_at: now, revoked_at: null }
      await db.insertInto("sessions").values(row).execute()
      return token
    },
    async studentFor(token: string, now: Date): Promise<Student | null> {
      const digest = hmac(key, token)
      const row = await db
        .selectFrom("sessions")
        .innerJoin("students", "students.public_id", "sessions.student_public_id")
        .select(["students.public_id", "students.first_name", "sessions.last_used_at"])
        .where("token_digest", "=", digest)
        .where("revoked_at", "is", null)
        .where("last_used_at", ">", new Date(now.getTime() - SESSION_IDLE_MS))
        .executeTakeFirst()
      if (row === undefined) return null
      if (now.getTime() - row.last_used_at.getTime() >= TOUCH_EVERY_MS) {
        await db.updateTable("sessions").set({ last_used_at: now }).where("token_digest", "=", digest).execute()
      }
      return { public_id: row.public_id, first_name: row.first_name }
    },
    async revoke(token: string, now: Date): Promise<void> {
      await db.updateTable("sessions").set({ revoked_at: now }).where("token_digest", "=", hmac(key, token)).execute()
    },
  }
}
