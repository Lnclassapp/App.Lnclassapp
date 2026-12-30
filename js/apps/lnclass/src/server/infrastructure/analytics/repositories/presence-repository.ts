import { db, sql } from "@lnclass/db"
import type { PresencePort } from "@lnclass/domain/analytics/ports/presence-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"

/** Un battement ajoute 60 s à la ligne du jour : 50 s d'écart au moins avec le précédent, 86 400 s par jour au plus. */
export class PresenceRepository implements PresencePort {
  async addBeat({ userId, day, at }: { userId: number; day: CalendarDate; at: Date }): Promise<boolean> {
    const { numAffectedRows } = await sql`
      INSERT INTO analytics_daily_presences (user_id, day, seconds, last_beat_at)
      VALUES (${userId}, ${day}, 60, ${at})
      ON CONFLICT (user_id, day) DO UPDATE
        SET seconds = LEAST(analytics_daily_presences.seconds + 60, 86400), last_beat_at = EXCLUDED.last_beat_at
        WHERE analytics_daily_presences.last_beat_at <= EXCLUDED.last_beat_at - INTERVAL '50 seconds'
          AND analytics_daily_presences.seconds < 86400`.execute(db())
    return numAffectedRows === 1n
  }
}
