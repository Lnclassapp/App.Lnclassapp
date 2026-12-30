import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { addDays } from "@lnclass/domain/shared/calendar-date"
import { expect } from "vitest"
import { AarrrQuery } from "#server/infrastructure/analytics/queries/aarrr-query.ts"
import { nullCache } from "#server/infrastructure/analytics/queries/cache.ts"
import { RollupDailyCounts } from "#server/infrastructure/analytics/queries/rollup-daily-counts.ts"
import { check, logActiveDay, logEvent, logSignup, onTestDatabase, rollUpThrough } from "./support.ts"

onTestDatabase()

const TODAY = "2026-03-30"
const YESTERDAY = "2026-03-29"
const FIRST = "2026-03-01"
const day = (days: number) => addDays(FIRST, days)
const aarrr = new AarrrQuery({ cache: nullCache })
const facts = () => db().selectFrom("analytics_student_facts").selectAll().orderBy("user_id").execute()

/** Douze élèves aux parcours croisés, et un inscrit du jour, jamais encore agrégé. */
async function seed(): Promise<() => Promise<unknown>> {
  const { id: school_id } = await create("schools", { name: "Ecole K" })
  for (let id = 1; id <= 12; id++) {
    const start = id % 4
    await logSignup(id, { at: day(start), school_id })
    if (id % 2 === 1) await logEvent("lesson_read", { at: day(start + 1), user_id: id, dedup_key: `read:${id}` })
    if (id <= 8) await logEvent("exercise_completed", { at: day(start + (id % 3 === 0 ? 9 : 1)), user_id: id, school_id })
    if (id % 3 !== 0) await logActiveDay(id, day(start + 7))
    if (id % 2 === 0) await logActiveDay(id, day(start + 9))
    if (id % 5 === 0) await logActiveDay(id, day(start + 20))
  }
  const card = { user_id: 2, school_id, properties: { price_xof: 1500 }, dedup_key: "card:2" }
  await logEvent("card_activated", { at: day(14), ...card })
  await logSignup(99, { at: TODAY, school_id })
  const range = { from: FIRST, to: TODAY }
  return async () => ({ all: await aarrr.funnel(range), school: await aarrr.funnel({ ...range, schoolId: school_id }) })
}

const lessonsRead = async () => (await aarrr.funnel({ from: FIRST, to: TODAY })).find((row) => row.step === "first_lesson_read")?.count ?? 0

check("le cumul écrit une ligne de faits par élève, le rejouer ne change rien", async () => {
  await seed()
  await rollUpThrough(YESTERDAY)
  const rows = await facts()
  expect(rows.map((row) => row.user_id)).toEqual(Array.from({ length: 12 }, (_, index) => index + 1))
  expect(rows[0]).toMatchObject({
    signed_up_on: day(1),
    first_lesson_on: day(2),
    first_exercise_on: day(2),
    activated: true,
    active_week_2: false,
    active_day_7: true,
    card_activated_on: null,
    last_active_on: day(8),
    active_offsets: [7],
  })
  expect(rows[1]).toMatchObject({
    first_lesson_on: null,
    first_exercise_on: day(3),
    activated: true,
    active_week_2: true,
    active_day_7: true,
    card_activated_on: day(14),
    last_active_on: day(11),
    active_offsets: [7, 9],
    active_weeks: [1, 2],
  })
  await rollUpThrough(YESTERDAY)
  expect(await facts()).toEqual(rows)
})

check("les chiffres sont les mêmes sans cumul, avec un cumul complet, ou partiel suivi d'événements", async () => {
  const answers = await seed()
  const fromJournal = await answers()
  await rollUpThrough(YESTERDAY)
  expect(await answers()).toEqual(fromJournal)

  await db().deleteFrom("analytics_daily_counts").execute()
  await db().deleteFrom("analytics_student_facts").execute()
  await rollUpThrough(day(5))
  expect(await answers()).toEqual(fromJournal)
})

check("un événement arrivé après le dernier jour agrégé compte tout de suite", async () => {
  await seed()
  await rollUpThrough(YESTERDAY)
  const before = await lessonsRead()
  await logEvent("lesson_read", { at: TODAY, user_id: 2, dedup_key: "read:2" })
  expect(await lessonsRead()).toBe(before + 1)
})

check("rejouer un jour ancien ne fait pas reculer les faits", async () => {
  const answers = await seed()
  await rollUpThrough(YESTERDAY)
  const before = await answers()
  await new RollupDailyCounts().call({ day: day(3) })
  expect(await answers()).toEqual(before)
})
