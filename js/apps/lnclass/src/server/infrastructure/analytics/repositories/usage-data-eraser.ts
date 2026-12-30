import { db } from "@lnclass/db"
import type { UsageDataEraserPort } from "@lnclass/domain/analytics/ports/usage-data-eraser-port"

const TABLES = [
  "analytics_events",
  "analytics_weekly_actives",
  "analytics_student_facts",
  "analytics_teacher_facts",
  "analytics_daily_presences",
  "analytics_user_interviews",
] as const

/** Efface le journal d'usage d'un compte supprimé ; les cumuls quotidiens, sans identifiant, restent (ADR-0151). */
export class UsageDataEraser implements UsageDataEraserPort {
  async eraseFor({ userId }: { userId: number }): Promise<true> {
    for (const table of TABLES) await db().deleteFrom(table).where("user_id", "=", userId).execute()
    return true
  }
}
