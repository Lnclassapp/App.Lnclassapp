import { db } from "@lnclass/db"
import { PushApproval } from "@lnclass/domain/communication/entities/push-approval"
import type { PushApprovalRepositoryPort } from "@lnclass/domain/communication/ports/push-approval-repository-port"

/** Lecture et purge seules (ADR-0147, amendement du 2026-11-27 II) : plus aucune validation n'est écrite. */
export class PushApprovalRepository implements PushApprovalRepositoryPort {
  async history({ since }: { since: Date }): Promise<PushApproval[]> {
    const rows = await db()
      .selectFrom("push_approvals")
      .selectAll()
      .where("approved_at", ">=", since)
      .orderBy("approved_at", "desc")
      .execute()
    return rows.map(
      (row) =>
        new PushApproval({
          id: row.id,
          onDate: row.on_date,
          motive: row.motive,
          approvedById: row.approved_by_id,
          approvedAt: row.approved_at,
          recipientsCount: row.recipients_count,
        }),
    )
  }

  /** La base efface les destinataires avec la validation (ON DELETE CASCADE). */
  async purgeBefore({ before }: { before: Date }): Promise<number> {
    const { numDeletedRows } = await db().deleteFrom("push_approvals").where("approved_at", "<", before).executeTakeFirstOrThrow()
    return Number(numDeletedRows)
  }
}
