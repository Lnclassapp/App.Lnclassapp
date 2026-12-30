import { db, transaction } from "@lnclass/db"
import { PushMotiveSetting } from "@lnclass/domain/communication/entities/push-motive-setting"
import type { PushMotiveSettingRepositoryPort } from "@lnclass/domain/communication/ports/push-motive-setting-repository-port"

/** Un réglage par motif ; l'absence de ligne vaut décoché. */
export class PushMotiveSettingRepository implements PushMotiveSettingRepositoryPort {
  async automaticMotives(): Promise<ReadonlySet<string>> {
    const rows = await db().selectFrom("push_motive_settings").select("motive").where("automatic", "=", true).execute()
    return new Set(rows.map(({ motive }) => motive))
  }

  async all(): Promise<PushMotiveSetting[]> {
    const rows = await db().selectFrom("push_motive_settings").selectAll().orderBy("motive").execute()
    return rows.map(
      (row) =>
        new PushMotiveSetting({
          motive: row.motive,
          automatic: row.automatic,
          updatedById: row.updated_by_id,
          updatedAt: row.updated_at,
        }),
    )
  }

  /** Le réglage et sa ligne d'historique entrent ensemble ou pas du tout. */
  async update({ motive, automatic, by, at }: { motive: string; automatic: boolean; by: number; at: Date }): Promise<void> {
    const setting = { automatic, updated_by_id: by, updated_at: at }
    await transaction(
      async () => {
        await db()
          .insertInto("push_motive_settings")
          .values({ motive, ...setting })
          .onConflict((conflict) => conflict.column("motive").doUpdateSet(setting))
          .execute()
        await db().insertInto("push_motive_setting_changes").values({ motive, automatic, changed_by_id: by, changed_at: at }).execute()
      },
      { requiresNew: true },
    )
  }

  async purgeChangesBefore({ before }: { before: Date }): Promise<number> {
    const { numDeletedRows } = await db()
      .deleteFrom("push_motive_setting_changes")
      .where("changed_at", "<", before)
      .executeTakeFirstOrThrow()
    return Number(numDeletedRows)
  }
}
