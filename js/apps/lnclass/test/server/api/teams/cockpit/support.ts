import { db } from "@lnclass/db"
import { type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"
import { afterEach, beforeEach, expect, vi } from "vitest"
import { logEvent } from "../../../../analytics/repositories/journal.ts"
import { type Reply, signInAs } from "../../../../support/index.ts"

/** Un mercredi : la dernière semaine close est celle du 30 nov. */
export const TODAY = new Date("2026-12-09T10:00:00Z")
export const MONDAY = "2026-11-30"
const HOUR = 3_600_000

export function onCockpitDay(): void {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: TODAY }))
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
}

type Actives = { week_start?: CalendarDate; role?: string; first?: number; school_id?: number | null; classroom_id?: number | null }
/** `count` comptes actifs une semaine, identifiants à partir de `first`. */
export async function actives(count: number, given: Actives = {}): Promise<void> {
  const { week_start = MONDAY, role = "student", first = 1000, school_id = null, classroom_id = null } = given
  const rows = Array.from({ length: count }, (_, index) => ({ week_start, user_id: first + index, role, school_id, classroom_id }))
  await db().insertInto("analytics_weekly_actives").values(rows).execute()
}

type Fact = { school_id?: number | null; classroom_id?: number | null; activated?: boolean }
export const studentFact = (user_id: number, signed_up_on: CalendarDate, given: Fact = {}) =>
  db()
    .insertInto("analytics_student_facts")
    .values({ user_id, signed_up_on, signed_up_at: new Date(startOfDay(signed_up_on).getTime() + 8 * HOUR), ...given })
    .execute()

export const use = (user_id: number, name: Parameters<typeof logEvent>[0], at: CalendarDate, role = "student") =>
  logEvent(name, { at, user_id, role })

/** La page lue par un membre de l'équipe, avec son statut attendu. */
export async function read<T>(path: string, status = 200): Promise<T> {
  const reply: Reply<T> = await (await signInAs("team")).get<T>(path)
  expect(reply.status, path).toBe(status)
  return reply.json
}

/** Des bornes de 0 à n - 1. */
export const range = (from: number, to: number): number[] => Array.from({ length: to - from }, (_, index) => from + index)
