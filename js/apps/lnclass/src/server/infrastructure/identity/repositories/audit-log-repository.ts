import { db, jsonb } from "@lnclass/db"
import { AuditAction } from "@lnclass/domain/identity/entities/audit-action"
import type { AuditEntry, AuditLogPort } from "@lnclass/domain/identity/ports/audit-log-port"
import { boundedPresence } from "./bounded-text.ts"

export class AuditLogRepository implements AuditLogPort {
  async record({ ip, ...entry }: AuditEntry & { ip?: string | null }): Promise<boolean> {
    await db()
      .insertInto("audit_events")
      .values({ ...rowOf(entry), ip_address: boundedPresence(ip, 45) })
      .execute()
    return true
  }

  /** ADR-0096 : une régénération de masse écrit une ligne par objet changé, en un seul INSERT par lot. */
  async recordMany({ entries }: { entries: readonly AuditEntry[] }): Promise<number> {
    if (entries.length === 0) return 0
    const written = await db().insertInto("audit_events").values(entries.map(rowOf)).executeTakeFirst()
    return Number(written.numInsertedOrUpdatedRows ?? 0)
  }

  /** Un lot par requête : aucun verrou long. Seule écriture après coup sur le journal, et elle ne vide que l'IP (ADR-0050, 0080). */
  async eraseIpsBefore({ at, batchSize }: { at: Date; batchSize: number }): Promise<number> {
    let erased = 0
    for (;;) {
      const rows = await db()
        .selectFrom("audit_events")
        .select("id")
        .where("created_at", "<", at)
        .where("ip_address", "is not", null)
        .limit(batchSize)
        .execute()
      if (rows.length === 0) return erased
      const ids = rows.map((row) => row.id)
      const updated = await db().updateTable("audit_events").set({ ip_address: null }).where("id", "in", ids).executeTakeFirst()
      erased += Number(updated.numUpdatedRows)
    }
  }
}

const rowOf = (entry: AuditEntry) => {
  if (!AuditAction.isValid(entry.action)) throw new RangeError(`action d'audit inconnue : ${entry.action}`)
  return {
    action: entry.action,
    actor_id: entry.actorId,
    subject_type: entry.subjectType ?? null,
    subject_id: entry.subjectId ?? null,
    metadata: jsonb(entry.metadata ?? {}),
    created_at: entry.at,
  }
}
