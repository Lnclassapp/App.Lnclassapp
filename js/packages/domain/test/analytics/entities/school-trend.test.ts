import { expect, test } from "vitest"
import { SchoolTrend } from "../../../src/analytics/entities/school-trend.ts"

test.each([
  ["100 à 70 : −30 %", 100, 70, true, "at_risk", -30, "call_director"],
  ["exactement −20 %", 100, 80, true, "at_risk", -20, "call_director"],
  ["−19 %", 100, 81, true, "stable", -19, "view_file"],
  ["exactement +10 %", 100, 110, true, "growing", 10, "ask_testimonial"],
  ["+9 %", 100, 109, true, "stable", 9, "view_file"],
  ["en hausse mais sans devoir depuis 14 jours", 100, 130, false, "at_risk", 30, "call_director"],
  ["sans point de départ", 0, 12, true, "stable", null, "view_file"],
  ["sans point de départ ni devoir", 0, 12, false, "at_risk", null, "call_director"],
  ["100 à 120", 100, 120, true, "growing", 20, "ask_testimonial"],
  ["sans changement", 100, 100, true, "stable", 0, "view_file"],
])("%s", (_title, learnersStart, learnersNow, recentAssignment, status, change, nextStep) => {
  expect(new SchoolTrend({ learnersStart, learnersNow, recentAssignment })).toMatchObject({ status, change, nextStep })
})
