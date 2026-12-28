import { db, sql } from "@lnclass/db"
import type { SampleRow } from "./collector.ts"

const RETENTION_MS = 90 * 86_400_000
export const HISTOGRAM_COLUMNS = [
  "le_100",
  "le_200",
  "le_300",
  "le_500",
  "le_750",
  "le_1000",
  "le_1500",
  "le_2000",
  "le_3000",
  "le_10000",
  "gt_10000",
] as const
const COUNTERS = ["count", "failures", "duration_ms_sum", ...HISTOGRAM_COLUMNS] as const

/** Écrit les mesures de santé (health_samples) et purge au-delà de 90 jours. */
export class SampleStore {
  /** Une seule instruction, quel que soit le nombre de lignes ; rend le nombre de lignes écrites. */
  async upsert(rows: readonly SampleRow[]): Promise<number> {
    if (rows.length === 0) return 0
    await db()
      .insertInto("health_samples")
      .values(rows.map(attributes))
      .onConflict((conflict) =>
        // Deux processus qui écrivent la même heure s'additionnent ; le maximum garde le plus grand.
        conflict.columns(["hour", "kind", "key"]).doUpdateSet({
          ...Object.fromEntries(COUNTERS.map((name) => [name, sql`health_samples.${sql.ref(name)} + excluded.${sql.ref(name)}`])),
          duration_ms_max: sql`GREATEST(health_samples.duration_ms_max, excluded.duration_ms_max)`,
        }),
      )
      .execute()
    return rows.length
  }

  /** Supprime les heures de plus de 90 jours et rend leur nombre. */
  async purge({ now = new Date() }: { now?: Date } = {}): Promise<number> {
    const { numDeletedRows } = await db()
      .deleteFrom("health_samples")
      .where("hour", "<", new Date(now.getTime() - RETENTION_MS))
      .executeTakeFirstOrThrow()
    return Number(numDeletedRows)
  }
}

const attributes = (row: SampleRow) => {
  const counts = row.histogram.counts
  return {
    hour: row.hour,
    kind: row.kind,
    key: row.key,
    count: row.count,
    failures: row.failures,
    duration_ms_sum: row.durationMsSum,
    duration_ms_max: row.durationMsMax,
    ...Object.fromEntries(HISTOGRAM_COLUMNS.map((name, index) => [name, counts[index] ?? 0])),
  }
}
