import { create, inRollback } from "@lnclass/db/testing"
import { addDays } from "@lnclass/domain/shared/calendar-date"
import { expect, it } from "vitest"
import type { SchoolHealthsModel } from "#contracts/teams/cockpit/school-healths.ts"
import schoolHealths, { schoolHealthsRoutes } from "#server/api/teams/cockpit/school-healths.routes.ts"
import { logEvent } from "../../../../analytics/repositories/journal.ts"
import { expectRights, testApp, withDatabase } from "../../../../support/index.ts"
import { actives, MONDAY, onCockpitDay, range, read } from "./support.ts"

withDatabase()
onCockpitDay()

const PATH = "/api/teams/dashboard/school_health"
const page = (query = "") => read<SchoolHealthsModel>(`${PATH}${query}`)

async function school(name: string, before: number, now: number) {
  const { id, public_id } = await create("schools", { name })
  await actives(before, { week_start: addDays(MONDAY, -28), first: id * 1000, school_id: id })
  await actives(now, { first: id * 1000, school_id: id })
  await logEvent("assignment_created", { at: addDays(MONDAY, 6), user_id: 1, role: "teacher", school_id: id })
  return public_id
}

/** Deux établissements : l'un à risque (100 puis 70 élèves), l'autre en croissance (100 puis 120). */
const check = (title: string, body: (ids: { risk: string; growing: string }) => Promise<void>, routes = schoolHealths) =>
  it(
    title,
    inRollback(async () => {
      testApp(routes)
      await body({ risk: await school("Collège Palmiers", 100, 70), growing: await school("Lycée Horizon", 100, 120) })
    }),
  )

check("100 puis 70 élèves : à risque, −30 %, en tête ; chaque état est compté", async ({ risk, growing }) => {
  const { rows, counts, total } = await page()
  expect(rows).toMatchObject([
    { publicId: risk, name: "Collège Palmiers", learners: 70, status: "at_risk", change: -30, series: [100, 0, 0, 0, 70] },
    { publicId: growing, name: "Lycée Horizon", learners: 120, status: "growing", change: 20 },
  ])
  expect([total, counts]).toEqual([2, { at_risk: 1, growing: 1, stable: 0 }])
  expect(JSON.stringify(rows)).not.toMatch(/"(id|schoolId)":/)
})

check("« En baisse » ne garde que les baisses, les compteurs restent ; un filtre inconnu montre tout", async ({ risk }) => {
  const down = await page("?filter=down")
  expect(down).toMatchObject({ filter: "down", total: 2, counts: { growing: 1 } })
  expect(down.rows.map(({ publicId }) => publicId)).toEqual([risk])
  expect(await page("?filter=zzz")).toMatchObject({ filter: "all", rows: [{}, {}] })
})

check("dix lignes, puis « Voir plus (2) » montre tout, sans parler du plafond", async () => {
  for (const index of range(0, 10)) await school(`École ${index}`, 10, 10)
  const short = await page()
  expect([short.rows.length, short.remaining, short.cappedTotal]).toEqual([10, 2, null])
  const full = await page("?more=1")
  expect([full.rows.length, full.remaining, full.cappedTotal]).toEqual([12, 0, null])
})

check(
  "« Voir plus » s'arrête au plafond et le dit",
  async () => {
    for (const index of range(0, 5)) await school(`École ${index}`, 10, 10)
    const { rows, remaining, cappedTotal } = await page("?more=1")
    expect([rows.length, remaining, cappedTotal]).toEqual([3, 0, 7])
  },
  schoolHealthsRoutes({ maxRows: 3 }),
)

check("une semaine sans données ne liste aucun établissement", async () => {
  expect(await page("?week=2026-09-14")).toMatchObject({ total: 0, rows: [] })
})

check("filtrée et dépliée, la page reste réservée à l'équipe", () =>
  expectRights(`GET ${PATH}?filter=down&more=1`, { visitor: 401, student: 404, teacher: 404, school_admin: 404, team: 200 }),
)
