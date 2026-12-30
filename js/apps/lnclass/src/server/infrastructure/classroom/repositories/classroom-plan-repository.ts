import { db } from "@lnclass/db"
import { ClassroomPlan, type ClassroomPlanEntry } from "@lnclass/domain/classroom/entities/classroom-plan"
import type { ClassroomPlanRepositoryPort } from "@lnclass/domain/classroom/ports/classroom-plan-repository-port"

/** Barème des classes générées (classroom_plan_entries), lu en une requête, écrit entrée par entrée. */
export class ClassroomPlanRepository implements ClassroomPlanRepositoryPort {
  async plan(): Promise<ClassroomPlan> {
    const rows = await db().selectFrom("classroom_plan_entries").select(["school_type", "level_id", "series_id", "count"]).execute()
    return new ClassroomPlan({
      entries: rows.map((row) => ({ schoolType: row.school_type, levelId: row.level_id, seriesId: row.series_id, count: row.count })),
    })
  }

  /**
   * Deux entrées au plus par modification (public, privé) : une recherche par clé suffit, sans upsert sur index partiel.
   * Une entrée créée au même instant par un autre membre bloque l'insertion : on la met alors à jour.
   */
  async save({ entries, at }: { entries: readonly ClassroomPlanEntry[]; at: Date }): Promise<void> {
    for (const entry of entries) if (!(await this.#update(entry, at)) && !(await this.#insert(entry, at))) await this.#update(entry, at)
  }

  async #update({ schoolType, levelId, seriesId, count }: ClassroomPlanEntry, at: Date): Promise<boolean> {
    const updated = await db()
      .updateTable("classroom_plan_entries")
      .set({ count, updated_at: at })
      .where("school_type", "=", schoolType)
      .where("level_id", "=", levelId)
      .where("series_id", "is not distinct from", seriesId)
      .executeTakeFirst()
    return updated.numUpdatedRows > 0n
  }

  async #insert({ schoolType, levelId, seriesId, count }: ClassroomPlanEntry, at: Date): Promise<boolean> {
    const inserted = await db()
      .insertInto("classroom_plan_entries")
      .values({ school_type: schoolType, level_id: levelId, series_id: seriesId, count, created_at: at, updated_at: at })
      .onConflict((conflict) => conflict.doNothing())
      .executeTakeFirst()
    return (inserted.numInsertedOrUpdatedRows ?? 0n) > 0n
  }
}
