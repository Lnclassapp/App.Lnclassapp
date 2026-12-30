import { expect, test } from "vitest"
import { WeekPulse } from "../../../src/analytics/entities/week-pulse.ts"

test.each([
  ["un mardi", "2026-12-08", ["2026-12-07", "2026-12-08"], ["2026-11-30", "2026-12-01"], 2],
  ["un lundi", "2026-12-07", ["2026-12-07", "2026-12-07"], ["2026-11-30", "2026-11-30"], 1],
  ["un dimanche", "2026-12-13", ["2026-12-07", "2026-12-13"], ["2026-11-30", "2026-12-06"], 7],
])("%s, la période va du lundi à aujourd'hui, comparée aux mêmes jours une semaine plus tôt", (_title, today, current, previous, days) => {
  expect(new WeekPulse({ today })).toMatchObject({
    current: { from: current[0], to: current[1] },
    previous: { from: previous[0], to: previous[1] },
    days,
  })
})

test.each([
  [1107, 1065, 4],
  [50, 100, -50],
  [100, 100, 0],
  [null, 100, -100],
  [10, null, null],
  [10, 0, null],
  [null, null, null],
])("de %j contre %j, la variation est %j", (current, previous, change) => {
  expect(new WeekPulse({ today: "2026-12-08" }).change(current, previous)).toBe(change)
})
