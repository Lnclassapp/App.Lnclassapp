import { db } from "@lnclass/db"
import { addDays } from "@lnclass/domain/shared/calendar-date"
import { expect } from "vitest"
import { RollupDailyActives } from "#server/infrastructure/analytics/queries/rollup-daily-actives.ts"
import { check, logActiveDay, logEvent, logSignup, onTestDatabase, sole } from "./support.ts"

onTestDatabase()

const D1 = "2026-11-01"
const day = (days: number) => addDays(D1, days)
const rollup = new RollupDailyActives()
const roll = (on: string) => rollup.call({ day: on })
const rows = () =>
  db().selectFrom("analytics_daily_actives").selectAll().orderBy("all_schools").orderBy("role").orderBy("school_id").execute()
const allRow = async (on: string, role: string) => (await rows()).find((row) => row.day === on && row.role === role && row.all_schools)
const counts = async (on: string, role: string) => {
  const row = await allRow(on, role)
  return row && [row.dau, row.wau, row.mau]
}

check("DAU, WAU et MAU d'un élève actif les jours 1, 5 et 20, et d'un enseignant actif le jour 20", async () => {
  const place = { school_id: 5 }
  for (const n of [1, 5, 20]) await logActiveDay(1, day(n - 1), "student", place)
  await logActiveDay(2, day(19), "teacher", place)
  await logActiveDay(3, day(9), "student", place)
  await roll(day(5))
  await roll(day(19))
  expect(await counts(day(5), "student")).toEqual([0, 1, 1])
  expect(await counts(day(5), "teacher")).toBeUndefined()
  expect(await counts(day(19), "student")).toEqual([1, 1, 2])
  expect(await counts(day(19), "teacher")).toEqual([1, 1, 1])
})

check("la ligne « tous » compte une fois un élève passé d'une école à l'autre ; chaque école garde son compte", async () => {
  await logActiveDay(1, D1, "student", { school_id: 5 })
  await logActiveDay(1, day(1), "student", { school_id: 6 })
  await logActiveDay(2, day(1), "student", { school_id: 6 })
  await roll(day(1))
  expect((await allRow(day(1), "student"))?.mau).toBe(2)
  const schools = (await rows()).filter((row) => !row.all_schools)
  expect(schools.map((row) => [row.school_id, row.dau, row.mau])).toEqual([
    [5, 0, 1],
    [6, 2, 2],
  ])
})

check("sans établissement : une ligne à l'école nulle, distincte de la ligne « tous »", async () => {
  await logActiveDay(1, D1)
  await roll(D1)
  expect((await rows()).map((row) => [row.school_id, row.all_schools])).toEqual([
    [null, false],
    [null, true],
  ])
})

check("les séries horaires sont cumulées à la fin de chaque heure : 9 h 10 et 15 h 40", async () => {
  const at = (time: string) => new Date(`2026-11-01T${time}:00Z`)
  await logEvent("active_day", { at: at("09:10"), user_id: 1, dedup_key: "a1" })
  await logEvent("active_day", { at: at("15:40"), user_id: 2, dedup_key: "a2" })
  await logSignup(1, { at: at("09:30") })
  await logEvent("exercise_completed", { at: at("15:50"), user_id: 2, dedup_key: "e1" })
  await roll(D1)
  const row = await allRow(D1, "student")
  if (!row) throw new Error("ligne attendue")
  const series = (hours: readonly number[] | null, ...indexes: number[]) => indexes.map((index) => hours?.[index])
  expect(row.actives_by_hour).toHaveLength(24)
  expect(series(row.actives_by_hour, 8, 9, 15, 23)).toEqual([0, 1, 2, row.dau])
  expect(series(row.signups_by_hour, 8, 9, 23)).toEqual([0, 1, 1])
  expect(series(row.exercises_by_hour, 8, 14, 15)).toEqual([0, 0, 1])
  expect(row.dau).toBe(2)
})

check("rejouer un jour rend les mêmes lignes et ne double rien", async () => {
  await logActiveDay(1, D1, "student", { school_id: 5 })
  await logActiveDay(2, D1, "teacher", { school_id: 5 })
  await roll(D1)
  const figures = async () => (await rows()).map(({ id: _id, ...row }) => row)
  const first = await figures()
  expect(await roll(D1)).toBe(first.length)
  expect(await figures()).toEqual(first)
})

check("une direction est active par n'importe quel fait ; une connexion seule ne suffit pas à un enseignant", async () => {
  await logEvent("announcement_published", { at: D1, user_id: 7, role: "school_admin", school_id: 5 })
  await logEvent("login_succeeded", { at: D1, user_id: 8, role: "teacher", school_id: 5 })
  await roll(D1)
  expect((await allRow(D1, "school_admin"))?.dau).toBe(1)
  expect(await allRow(D1, "teacher")).toBeUndefined()
})

check("fait enseignant : première inscription, décalages actifs par followup_viewed, rien d'un élève", async () => {
  await logSignup(10, { at: D1, role: "teacher", school_id: 5 })
  await logEvent("followup_viewed", { at: day(2), user_id: 10, role: "teacher", school_id: 5 })
  await logEvent("login_succeeded", { at: day(3), user_id: 10, role: "teacher", school_id: 5 })
  await logSignup(11, { at: D1 })
  await roll(day(2))
  const fact = sole(await db().selectFrom("analytics_teacher_facts").selectAll().execute())
  expect([fact.user_id, fact.school_id, fact.signed_up_on, fact.active_offsets]).toEqual([10, 5, D1, [2]])
})

check("daysToRoll part du dernier jour agrégé, sinon du premier événement ; vide sans événement", async () => {
  expect(await rollup.daysToRoll({ through: day(3) })).toEqual([])
  await logActiveDay(1, D1)
  expect(await rollup.daysToRoll({ through: day(2) })).toEqual([D1, day(1), day(2)])
  await roll(day(1))
  expect(await rollup.daysToRoll({ through: day(2) })).toEqual([day(1), day(2)])
})
