import type { TrialReport } from "@lnclass/trial-contract"
import type { Db } from "./database.ts"

export type StoredReport = { received_at: Date; report: TrialReport }

export function reportRepository(db: Db) {
  return {
    async save(report: TrialReport, receivedAt: Date): Promise<void> {
      await db
        .insertInto("reports")
        .values({ device_id: report.device_id, received_at: receivedAt, report: JSON.stringify(report) })
        .execute()
    },
    /** Du plus ancien au plus récent. */
    all: (): Promise<StoredReport[]> => db.selectFrom("reports").select(["received_at", "report"]).orderBy("id").execute(),
  }
}
