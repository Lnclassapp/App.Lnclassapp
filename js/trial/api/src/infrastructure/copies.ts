import type { ServerCopy } from "@lnclass/trial-contract"
import type { CopyRepository } from "../domain/ports.ts"
import type { Db } from "./database.ts"

// La page Mesures rend des centaines de copies et les cherche ici : une liste trop courte les dirait perdues.
export const LISTED_COPIES = 2000

export function copyRepository(db: Db): CopyRepository & { listFor(studentId: string): Promise<ServerCopy[]> } {
  return {
    async findPercent(studentId, clientCopyId) {
      const row = await db
        .selectFrom("copies")
        .select("percent")
        .where("student_public_id", "=", studentId)
        .where("client_copy_id", "=", clientCopyId)
        .executeTakeFirst()
      return row?.percent ?? null
    },
    async insert(copy) {
      const row = { ...copy, answers: JSON.stringify(copy.answers), results: JSON.stringify(copy.results) }
      const written = await db
        .insertInto("copies")
        .values(row)
        .onConflict((conflict) => conflict.columns(["student_public_id", "client_copy_id"]).doNothing())
        .returning("client_copy_id")
        .executeTakeFirst()
      return written !== undefined
    },
    async listFor(studentId) {
      const rows = await db
        .selectFrom("copies")
        .select(["client_copy_id", "exercise_public_id", "percent", "submitted_at", "received_at"])
        .where("student_public_id", "=", studentId)
        .orderBy("submitted_at", "desc")
        .orderBy("client_copy_id")
        .limit(LISTED_COPIES)
        .execute()
      return rows.map((row) => ({ ...row, submitted_at: row.submitted_at.toISOString(), received_at: row.received_at.toISOString() }))
    },
  }
}
