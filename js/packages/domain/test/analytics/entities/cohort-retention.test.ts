import { expect, test } from "vitest"
import { CohortRetention } from "../../../src/analytics/entities/cohort-retention.ts"
import { SchoolWeek } from "../../../src/analytics/entities/school-week.ts"

const MONDAY = "2026-11-02"
const asOf = (date: string) => ({ asOf: SchoolWeek.containing(date) })
const cohort = (actives: [number, number][] = [], size = 10, monday = MONDAY) =>
  new CohortRetention({ monday, size, actives: new Map(actives) })

test("une cellule pas encore atteinte est vide, jamais 0 %", () => {
  expect([4, 5, 6].map((step) => cohort().rate(step, asOf("2026-11-30")))).toEqual([0, null, null])
})

test("le taux est la part de la cohorte active cette semaine-là", () => {
  expect(cohort([[1, 3]]).rate(1, asOf("2026-11-30"))).toBe(30)
})

test("combiner des segments additionne tailles et actifs de la même semaine", () => {
  const parts = [
    cohort([[1, 1]], 4),
    cohort(
      [
        [1, 2],
        [2, 1],
      ],
      6,
    ),
    cohort([], 1, "2026-11-09"),
  ]
  const combined = CohortRetention.combine(parts)
  expect(combined.map(({ monday, size, actives }) => [monday, size, Object.fromEntries(actives)])).toEqual([
    [MONDAY, 10, { 1: 3, 2: 1 }],
    ["2026-11-09", 1, {}],
  ])
})

test("complète : toutes les marches jusqu'à la dernière sont atteintes", () => {
  expect(cohort().isComplete(6, asOf("2026-12-14"))).toBe(true)
  expect(cohort().isComplete(6, asOf("2026-12-07"))).toBe(false)
})
