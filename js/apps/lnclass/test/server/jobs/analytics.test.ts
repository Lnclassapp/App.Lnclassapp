import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { afterEach, expect, it, vi } from "vitest"
import { captureLogs } from "#server/http/log.ts"
import { RollupDailyCounts } from "#server/infrastructure/analytics/queries/rollup-daily-counts.ts"
import purgePresences from "#server/jobs/analytics/purge-presences.job.ts"
import rollupDailyCounts from "#server/jobs/analytics/rollup-daily-counts.job.ts"
import { logActiveDay, logEvent, logSignup } from "../../analytics/queries/support.ts"
import { withDatabase } from "../../support/index.ts"

withDatabase()
afterEach(() => {
  captureLogs(null)
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const DAY: CalendarDate = "2026-03-05"
const travel = (at: string): void => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(at) })
}
const rollup = (day?: CalendarDate) => rollupDailyCounts.perform(day ? { day } : {})
const place = { school_id: 5, classroom_id: 7 }

async function seed(): Promise<void> {
  for (const id of [1, 2]) await logSignup(id, { at: DAY, ...place, properties: { source: "whatsapp" } })
  for (const key of ["done:1", "done:2"]) await logEvent("exercise_completed", { at: DAY, user_id: 1, dedup_key: key, ...place })
  for (const at of [DAY, addDays(DAY, 1)]) await logEvent("visit_landed", { at, role: null })
}
const counts = () =>
  db()
    .selectFrom("analytics_daily_counts")
    .select(["day", "name", "role", "school_id", "classroom_id", "source", "events", "users"])
    .orderBy("day")
    .orderBy("name")
    .execute()
const weeks = () => db().selectFrom("analytics_weekly_actives").select(["week_start", "user_id"]).orderBy("week_start").execute()
const actives = () => db().selectFrom("analytics_daily_actives").select(["day", "role", "all_schools", "dau"]).orderBy("id").execute()
const daysOf = (rows: readonly { day: CalendarDate }[]) => [...new Set(rows.map(({ day }) => day))].sort()

it(
  "les temps passés de plus de 90 jours partent, les autres restent ; le nombre se journalise, zéro compris",
  inRollback(async () => {
    travel("2026-12-10T04:00:00Z")
    const { id: user_id } = await create("users", { role: "student" })
    const days = [-91, -90, -89, 0].map((shift) => addDays("2026-12-10", shift))
    for (const day of days) await create("analytics_daily_presences", { user_id, day, seconds: 60, last_beat_at: new Date() })
    const lines: unknown[] = []
    captureLogs((line) => lines.push(JSON.parse(line)))

    expect(await purgePresences.perform({})).toBe(1)
    expect((await db().selectFrom("analytics_daily_presences").select("day").orderBy("day").execute()).map(({ day }) => day)).toEqual(
      days.slice(1),
    )
    expect(await purgePresences.perform({})).toBe(0)
    expect(lines).toMatchObject([
      { event: "presences_purged", rows: 1 },
      { event: "presences_purged", rows: 0 },
    ])
  }),
)

it(
  "un jour se cumule par nom, rôle, école, classe et source ; le rejouer ne double rien",
  inRollback(async () => {
    await seed()
    expect(await rollup(DAY)).toEqual([DAY])
    const first = await counts()
    expect(first).toEqual([
      { day: DAY, name: "exercise_completed", role: "student", ...place, source: null, events: 2, users: 1 },
      { day: DAY, name: "signup_completed", role: "student", ...place, source: "whatsapp", events: 2, users: 2 },
      { day: DAY, name: "visit_landed", role: null, school_id: null, classroom_id: null, source: null, events: 1, users: 0 },
    ])
    await rollup(DAY)
    expect(await counts()).toEqual(first)
  }),
)

it(
  "sans jour, la tâche rattrape du dernier jour cumulé, rejoué, jusqu'à hier",
  inRollback(async () => {
    await seed()
    await logEvent("visit_landed", { at: addDays(DAY, 3), role: null })
    await rollup(DAY)
    // Arrivée tardive sur le dernier jour cumulé.
    await logEvent("visit_landed", { at: DAY, role: null })
    travel("2026-03-09T01:10:00Z")
    const lines: unknown[] = []
    captureLogs((line) => lines.push(JSON.parse(line)))

    expect(await rollup()).toEqual([0, 1, 2, 3].map((shift) => addDays(DAY, shift)))
    const visits = (await counts()).filter(({ name }) => name === "visit_landed")
    expect(visits.map(({ day, events }) => [day, events])).toEqual([
      [DAY, 2],
      [addDays(DAY, 1), 1],
      [addDays(DAY, 3), 1],
    ])
    expect(lines).toMatchObject([{ event: "analytics_rolled_up", days: 4, weeks: 2 }])
  }),
)

it(
  "un échec le second jour remonte et garde le premier jour écrit",
  inRollback(async () => {
    await seed()
    const real = RollupDailyCounts.prototype.call
    vi.spyOn(RollupDailyCounts.prototype, "call").mockImplementation(function (this: RollupDailyCounts, given) {
      return given.day === addDays(DAY, 1) ? Promise.reject(new Error("panne")) : real.call(this, given)
    })
    travel("2026-03-07T01:10:00Z")
    await expect(rollup()).rejects.toThrow("panne")
    expect(daysOf(await counts())).toEqual([DAY])
  }),
)

it(
  "sans aucun événement, rien ne se cumule",
  inRollback(async () => expect(await rollup()).toEqual([])),
)

it(
  "la nuit cumule la semaine scolaire courante et la précédente ; un jour rejoué, la sienne seule",
  inRollback(async () => {
    for (const [at, user_id] of [
      ["2026-03-03", 1],
      ["2026-03-09", 2],
      ["2026-02-24", 3],
    ] as const)
      await logEvent("exercise_completed", { at, user_id })
    await rollup("2026-03-03")
    expect(await weeks()).toEqual([{ week_start: "2026-03-02", user_id: 1 }])
    travel("2026-03-10T01:10:00Z")
    await rollup()
    expect(await weeks()).toEqual([
      { week_start: "2026-03-02", user_id: 1 },
      { week_start: "2026-03-09", user_id: 2 },
    ])
  }),
)

it(
  "sans jour, l'activité quotidienne se rattrape jusqu'à hier",
  inRollback(async () => {
    const before = addDays(DAY, -1)
    await logSignup(1, { at: before, role: "teacher", school_id: 5 })
    await logActiveDay(2, before, "student", { school_id: 5 })
    travel("2026-03-06T01:10:00Z")
    await rollup()
    const rows = await actives()
    expect(daysOf(rows)).toEqual([before, DAY])
    expect(rows).toContainEqual({ day: before, role: "student", all_schools: true, dau: 1 })
    expect(await db().selectFrom("analytics_teacher_facts").select("id").execute()).toHaveLength(1)
  }),
)

it(
  "avec un jour, seule l'activité de ce jour s'écrit, et la rejouer ne change rien",
  inRollback(async () => {
    await logActiveDay(2, DAY, "student", { school_id: 5 })
    await rollup(DAY)
    const first = await actives()
    await rollup(DAY)
    expect(daysOf(first)).toEqual([DAY])
    expect(await actives()).toEqual(first)
  }),
)

it("les horaires de Rails : 1 h 10 et 1 h 40, chaque nuit", () =>
  expect([rollupDailyCounts.cron, purgePresences.cron]).toEqual(["10 1 * * *", "40 1 * * *"]))
