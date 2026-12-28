import { type AnalyticsEventsTable, db, jsonb, transaction } from "@lnclass/db"
import type { Event } from "@lnclass/domain/analytics/entities/event"
import type { EventLogPort } from "@lnclass/domain/analytics/ports/event-log-port"
import type { Insertable } from "kysely"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"

/** Journal d'usage, en ajout seul : un doublon (name, dedup_key) est ignoré. */
export class EventLogRepository implements EventLogPort {
  readonly #errors: Pick<typeof errorReporter, "report">

  constructor({ errors = errorReporter }: { errors?: Pick<typeof errorReporter, "report"> } = {}) {
    this.#errors = errors
  }

  /** Écart assumé à « pas d'échec avalé » : borné à cet adaptateur, signalé, testé. Le geste de l'utilisateur continue. */
  async record({ event }: { event: Event }): Promise<boolean> {
    try {
      await insert([event])
      return true
    } catch (error) {
      const context = { event: event.name, user_id: event.userId, dedup_key: event.dedupKey }
      this.#errors.report(error, { handled: true, severity: "error", context })
      return false
    }
  }

  async recordMany({ events }: { events: readonly Event[] }): Promise<number> {
    return events.length === 0 ? 0 : insert(events)
  }
}

/** Le savepoint protège la transaction du geste d'une erreur SQL. */
const insert = (events: readonly Event[]): Promise<number> =>
  transaction(
    async () => {
      const { numInsertedOrUpdatedRows } = await db()
        .insertInto("analytics_events")
        .values(events.map(toRow))
        .onConflict((conflict) => conflict.columns(["name", "dedup_key"]).where("dedup_key", "is not", null).doNothing())
        .executeTakeFirstOrThrow()
      return Number(numInsertedOrUpdatedRows ?? 0)
    },
    { requiresNew: true },
  )

const toRow = (event: Event): Insertable<AnalyticsEventsTable> => ({
  name: event.name,
  user_id: event.userId,
  visitor_id: event.visitorId,
  role: event.role,
  school_id: event.schoolId,
  classroom_id: event.classroomId,
  occurred_at: event.occurredAt,
  occurred_on: event.occurredOn,
  properties: jsonb(event.properties),
  dedup_key: event.dedupKey,
  backfilled: event.backfilled,
})
