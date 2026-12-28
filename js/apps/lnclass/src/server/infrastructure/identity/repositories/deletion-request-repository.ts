import { db, isUniqueViolation, transaction } from "@lnclass/db"
import { DeletionRequest } from "@lnclass/domain/identity/entities/deletion-request"
import type { DeletionRequestRepositoryPort } from "@lnclass/domain/identity/ports/deletion-request-repository-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { failure, type Result, success } from "@lnclass/domain/shared/result"

const COLUMNS = ["id", "user_id", "requested_on", "status"] as const
type Row = { id: number; user_id: number; requested_on: CalendarDate; status: string }

export class DeletionRequestRepository implements DeletionRequestRepositoryPort {
  async pendingFor({ userId }: { userId: number }): Promise<DeletionRequest | null> {
    const row = await pending(userId).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  /** Point de sauvegarde : une demande déjà en attente (index unique partiel) ne casse pas la transaction englobante. */
  async record(input: { userId: number; requestedOn: CalendarDate; recordedById: number; at: Date }): Promise<Result<DeletionRequest>> {
    const { userId, requestedOn, recordedById, at } = input
    const values = { user_id: userId, requested_on: requestedOn, recorded_by_id: recordedById, status: DeletionRequest.PENDING }
    try {
      const row = await transaction(
        () =>
          db()
            .insertInto("account_deletion_requests")
            .values({ ...values, created_at: at, updated_at: at })
            .returning(COLUMNS)
            .executeTakeFirstOrThrow(),
        { requiresNew: true },
      )
      return success(toEntity(row))
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      return failure("conflict", { base: ["already_pending"] })
    }
  }

  /** La ligne en attente reste verrouillée jusqu'à la fin de la transaction : une clôture concurrente attend, puis ne la trouve plus. */
  async close(input: { userId: number; status: "processed" | "cancelled"; closedById: number; at: Date }): Promise<DeletionRequest | null> {
    const { userId, status, closedById, at } = input
    const row = await pending(userId).forUpdate().executeTakeFirst()
    if (!row) return null
    await db()
      .updateTable("account_deletion_requests")
      .set({ status, closed_at: at, closed_by_id: closedById, updated_at: at })
      .where("id", "=", row.id)
      .execute()
    return toEntity({ ...row, status })
  }
}

const pending = (userId: number) =>
  db()
    .selectFrom("account_deletion_requests")
    .select(COLUMNS)
    .where("user_id", "=", userId)
    .where("status", "=", DeletionRequest.PENDING)
    .limit(1)

const toEntity = (row: Row): DeletionRequest =>
  new DeletionRequest({ id: row.id, userId: row.user_id, requestedOn: row.requested_on, status: row.status })
