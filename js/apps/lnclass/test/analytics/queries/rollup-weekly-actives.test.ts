import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { expect, test } from "vitest"
import { RollupWeeklyActives } from "#server/infrastructure/analytics/queries/rollup-weekly-actives.ts"
import { check, logEvent, onTestDatabase } from "./support.ts"

onTestDatabase()

const MONDAY = "2026-11-30"
const week = new SchoolWeek({ monday: MONDAY })
const rollup = new RollupWeeklyActives()
const rolled = (monday = MONDAY) =>
  db()
    .selectFrom("analytics_weekly_actives")
    .where("week_start", "=", monday)
    .orderBy("user_id")
    .select(["user_id", "role", "school_id", "classroom_id"])
    .execute()

check("plusieurs exercices : une fois ; dimanche 23 h 59 est dans la semaine, lundi 0 h dans la suivante", async () => {
  const place = { school_id: 5, classroom_id: 9 }
  await logEvent("exercise_completed", { at: new Date("2026-11-30T00:00:00Z"), user_id: 1, ...place })
  await logEvent("exercise_completed", { at: new Date("2026-12-06T23:59:00Z"), user_id: 1, ...place })
  await logEvent("exercise_completed", { at: new Date("2026-12-07T00:00:00Z"), user_id: 2 })
  await rollup.call({ weeks: [week, week.shift(1)] })
  expect(await rolled()).toEqual([{ user_id: 1, role: "student", ...place }])
  expect((await rolled("2026-12-07")).map((row) => row.user_id)).toEqual([2])
})

check("un rappel suffit à rendre un enseignant actif, jamais un élève", async () => {
  const at = "2026-12-03"
  await logEvent("reminder_sent", { at, user_id: 10, role: "teacher", school_id: 5 })
  await logEvent("followup_viewed", { at, user_id: 11, role: "teacher" })
  await logEvent("active_day", { at, user_id: 12, role: "teacher" })
  await logEvent("login_succeeded", { at, user_id: 13, role: "teacher" })
  await logEvent("reminder_sent", { at, user_id: 14 })
  await logEvent("active_day", { at, user_id: 15 })
  await rollup.call({ weeks: [week] })
  expect((await rolled()).map((row) => [row.user_id, row.role])).toEqual([10, 11, 12].map((id) => [id, "teacher"]))
})

check("rejouer une semaine remplace ses lignes et laisse les autres", async () => {
  await logEvent("exercise_completed", { at: "2026-12-01", user_id: 1 })
  await create("analytics_weekly_actives", { week_start: MONDAY, user_id: 99, role: "student" })
  await create("analytics_weekly_actives", { week_start: "2026-11-23", user_id: 98, role: "student" })
  expect(await rollup.call({ weeks: [week] })).toBe(1)
  await rollup.call({ weeks: [week] })
  expect((await rolled()).map((row) => row.user_id)).toEqual([1])
  expect((await rolled("2026-11-23")).map((row) => row.user_id)).toEqual([98])
})

test("weeksBetween liste chaque semaine, de celle de from à celle de through", () => {
  const weeks = rollup.weeksBetween({ from: "2026-11-18", through: "2026-12-09" })
  expect(weeks.map((each) => each.monday)).toEqual(["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"])
})
