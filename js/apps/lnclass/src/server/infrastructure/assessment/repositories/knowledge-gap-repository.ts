import type { KnowledgeGapsTable } from "@lnclass/db"
import { db, isUniqueViolation, sql, transaction } from "@lnclass/db"
import { KnowledgeGap, type KnowledgeGapStatus } from "@lnclass/domain/assessment/entities/knowledge-gap"
import type { KnowledgeGapRepositoryPort } from "@lnclass/domain/assessment/ports/knowledge-gap-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import type { Selectable } from "kysely"

type StudentEssential = { studentId: number; essentialId: number }

export class KnowledgeGapRepository implements KnowledgeGapRepositoryPort {
  async pendingFor({ studentId, essentialId }: { studentId: number; essentialId: number | null }): Promise<KnowledgeGap | null> {
    if (essentialId === null) return null
    const row = await db()
      .selectFrom("knowledge_gaps")
      .selectAll()
      .where("student_id", "=", studentId)
      .where("essential_id", "=", essentialId)
      .where("status", "=", "pending")
      .limit(1)
      .executeTakeFirst()
    return row ? toEntity(row) : null
  }

  async find({ id }: { id: number }): Promise<KnowledgeGap | null> {
    const row = await db().selectFrom("knowledge_gaps").selectAll().where("id", "=", id).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  /** Deux clôtures concurrentes : la seconde heurte l'index partiel et reçoit la lacune ouverte par la première. */
  async open({
    studentId,
    essentialId,
    sourceSessionId,
    at,
  }: StudentEssential & { sourceSessionId: number; at: Date }): Promise<KnowledgeGap> {
    try {
      // Point de sauvegarde : seule une violation d'index unique est traduite, sans casser la transaction du use case.
      const row = await transaction(
        () =>
          db()
            .insertInto("knowledge_gaps")
            .values({
              public_id: newPublicId(),
              student_id: studentId,
              essential_id: essentialId,
              source_session_id: sourceSessionId,
              status: "pending",
              failed_sessions_count: 1,
              created_at: at,
              updated_at: at,
            })
            .returningAll()
            .executeTakeFirstOrThrow(),
        { requiresNew: true },
      )
      return toEntity(row)
    } catch (error) {
      const pending = isUniqueViolation(error) ? await this.pendingFor({ studentId, essentialId }) : null
      if (!pending) throw error
      return pending
    }
  }

  async increment({ id }: { id: number }): Promise<true> {
    await db()
      .updateTable("knowledge_gaps")
      .set({ failed_sessions_count: sql<number>`failed_sessions_count + 1` })
      .where("id", "=", id)
      .execute()
    return true
  }

  async resolve({
    id,
    status,
    sessionId,
    at,
  }: {
    id: number
    status: "remediated" | "self_corrected"
    sessionId: number
    at: Date
  }): Promise<true> {
    await db()
      .updateTable("knowledge_gaps")
      .set({ status, resolved_by_session_id: sessionId, resolved_at: at, updated_at: at })
      .where("id", "=", id)
      .where("status", "=", "pending")
      .execute()
    return true
  }
}

const toEntity = (row: Selectable<KnowledgeGapsTable>): KnowledgeGap =>
  new KnowledgeGap({
    id: row.id,
    studentId: row.student_id,
    essentialId: row.essential_id,
    status: row.status as KnowledgeGapStatus,
    failedSessionsCount: row.failed_sessions_count,
  })
