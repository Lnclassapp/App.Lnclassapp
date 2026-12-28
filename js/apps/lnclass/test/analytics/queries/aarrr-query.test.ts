import type { AarrrFilters } from "@lnclass/domain/analytics/ports/aarrr-read-port"
import { addDays } from "@lnclass/domain/shared/calendar-date"
import { expect } from "vitest"
import { AarrrQuery } from "#server/infrastructure/analytics/queries/aarrr-query.ts"
import { MemoryCache, nullCache } from "#server/infrastructure/analytics/queries/cache.ts"
import { check, logActiveDay, logEvent, logSignup, onTestDatabase, rollUpThrough, statementsOf } from "./support.ts"

onTestDatabase()

const FROM = "2026-03-01"
const range = { from: FROM, to: "2026-03-31" }
const query = new AarrrQuery({ cache: nullCache })
const visit = (at: string) => logEvent("visit_landed", { at, role: null })
const read = async (key: "count" | "since", filters: Partial<AarrrFilters> = {}) =>
  Object.fromEntries((await query.funnel({ ...range, ...filters })).map((row) => [row.step, row[key]]))

check("sans aucun événement : les six marches dans l'ordre, null partout sauf les visites, jamais zéro", async () => {
  const funnel = await query.funnel(range)
  expect(funnel.map((row) => row.step)).toEqual([
    "visits",
    "signups",
    "first_lesson_read",
    "first_exercise_completed",
    "active_week_2",
    "card_activated",
  ])
  expect(funnel.slice(1).map((row) => row.count)).toEqual([null, null, null, null, null])
})

check("la cohorte des inscrits marche par marche ; semaine 2 : un jour actif de J8 à J14", async () => {
  for (const id of [1, 2, 3, 4]) await logSignup(id, { at: FROM })
  await visit(FROM)
  await visit(FROM)
  for (const id of [1, 2, 3]) await logEvent("lesson_read", { at: FROM, user_id: id, dedup_key: `read:${id}:1` })
  for (const id of [1, 2]) await logEvent("exercise_completed", { at: "2026-03-02", user_id: id, dedup_key: `done:${id}` })
  for (const [id, offset] of [
    [1, 4],
    [2, 8],
    [3, 14],
    [4, 15],
  ] as const)
    await logActiveDay(id, addDays(FROM, offset))
  await logEvent("card_activated", { at: "2026-03-20", user_id: 2, dedup_key: "card:x:on", properties: { price_xof: 10_000 } })
  expect(await read("count")).toEqual({
    visits: 2,
    signups: 4,
    first_lesson_read: 3,
    first_exercise_completed: 2,
    active_week_2: 2,
    card_activated: 1,
  })
})

check("un filtre d'établissement rend les visites anonymes non mesurées", async () => {
  await visit(FROM)
  await logSignup(1, { at: FROM, school_id: 5 })
  expect(await read("count", { schoolId: 5 })).toMatchObject({ visits: null, signups: 1 })
})

check("une mesure qui commence dans la période dit depuis quand", async () => {
  await logSignup(1, { at: "2026-03-10" })
  await visit("2026-03-12")
  expect(await read("since")).toMatchObject({ visits: "2026-03-12", signups: "2026-03-10", card_activated: null })
})

check("une deuxième lecture des mêmes filtres vient du cache, sans SQL", async () => {
  await logSignup(1, { at: "2026-03-05" })
  const cached = new AarrrQuery({ cache: new MemoryCache() })
  const funnel = await cached.funnel(range)
  expect(await statementsOf(async () => expect(await cached.funnel(range)).toEqual(funnel))).toEqual([])
})

check("trois requêtes SQL au plus, filtre d'établissement compris", async () => {
  for (let n = 0; n < 20; n++) await logSignup(n + 1, { at: addDays(FROM, n % 10) })
  await visit(FROM)
  await rollUpThrough("2026-03-08")
  for (const filter of [{}, { schoolId: 5 }]) {
    const statements = await statementsOf(() => query.funnel({ ...range, ...filter }))
    expect(statements.length).toBeGreaterThan(0)
    expect(statements.length).toBeLessThanOrEqual(3)
  }
})
