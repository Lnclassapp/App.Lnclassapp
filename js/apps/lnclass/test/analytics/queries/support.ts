import { type DB, db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import type { EventProperties } from "@lnclass/domain/analytics/entities/event"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { Updateable } from "kysely"
import pg from "pg"
import { afterAll, beforeAll, test, vi } from "vitest"
import { RollupDailyCounts } from "#server/infrastructure/analytics/queries/rollup-daily-counts.ts"
import { logEvent } from "../repositories/journal.ts"

export { logEvent, logSignup } from "../repositories/journal.ts"

export function onTestDatabase(): void {
  let drop = async () => {}
  beforeAll(async () => {
    drop = (await useTestDatabase()).drop
  })
  afterAll(() => drop())
}

/** Un test dont toutes les écritures sont annulées. */
export const check = (title: string, body: () => Promise<void>): void => test(title, inRollback(body))

/** Les requêtes SQL envoyées pendant le travail, sans les ordres de transaction ni le réglage du JIT. */
export async function statementsOf(work: () => Promise<unknown>): Promise<string[]> {
  const spy = vi.spyOn(pg.Client.prototype, "query")
  try {
    await work()
    return spy.mock.calls
      .map((call: unknown[]) => String(call[0]))
      .filter((sql) => !/^\s*(begin|commit|rollback|savepoint|release|set local jit)/i.test(sql))
  } finally {
    spy.mockRestore()
  }
}

type Place = { school_id?: number; classroom_id?: number; properties?: EventProperties }

export const logActiveDay = (user_id: number, on: CalendarDate, role = "student", place: Place = {}) =>
  logEvent("active_day", { at: on, user_id, role, dedup_key: `active:${user_id}:${on}`, ...place })

/** Remplit les cumuls comme la tâche nocturne, du premier jour du journal à `through`. */
export async function rollUpThrough(through: CalendarDate): Promise<void> {
  const row = await db()
    .selectFrom("analytics_events")
    .select(({ fn }) => fn.min("occurred_on").as("first"))
    .executeTakeFirstOrThrow()
  if (row.first === null) return
  for (let day: CalendarDate = row.first; day <= through; day = addDays(day, 1)) await new RollupDailyCounts().call({ day })
}

export async function update<T extends keyof DB & string>(table: T, id: number, values: Updateable<DB[T]>): Promise<void> {
  await db()
    .updateTable(table as "users")
    .set(values as never)
    .where("id", "=", id)
    .executeTakeFirstOrThrow()
}

export const joinClass = (student_id: number, classroom_id: number, given: { primary?: boolean; joined_at?: Date } = {}) =>
  create("classroom_students", { student_id, classroom_id, primary: true, joined_via: "standard", ...given })

export function sole<T>(rows: readonly T[]): T {
  const [row] = rows
  if (row === undefined || rows.length !== 1) throw new Error(`une seule ligne attendue, ${rows.length} trouvées`)
  return row
}
