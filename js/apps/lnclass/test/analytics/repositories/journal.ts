import type { AnalyticsEventsTable } from "@lnclass/db"
import { jsonb } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { EventName, EventProperties } from "@lnclass/domain/analytics/entities/event"
import { type CalendarDate, startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { Insertable } from "kysely"

type Given = { at: Date | CalendarDate; properties?: EventProperties } & Partial<Omit<Insertable<AnalyticsEventsTable>, "properties">>

/** Une ligne du journal écrite sans use case ; une date vaut midi UTC. */
export function logEvent(name: EventName, { at, properties = {}, ...given }: Given) {
  const occurred_at = typeof at === "string" ? new Date(startOfDay(at).getTime() + 12 * 3_600_000) : at
  return create("analytics_events", {
    name,
    role: "student",
    occurred_at,
    occurred_on: toCalendarDate(occurred_at),
    properties: jsonb(properties),
    ...given,
  })
}

export const logSignup = (user_id: number, given: Given) =>
  logEvent("signup_completed", { user_id, dedup_key: `user:${user_id}`, ...given })
