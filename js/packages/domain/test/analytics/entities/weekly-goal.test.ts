import { expect, test } from "vitest"
import { HolidayCalendar } from "../../../src/analytics/entities/holiday-calendar.ts"
import { SchoolWeek } from "../../../src/analytics/entities/school-week.ts"
import { WeeklyGoal } from "../../../src/analytics/entities/weekly-goal.ts"

const week = new SchoolWeek({ monday: "2026-11-30" })
const lastWeek = week.previous
const holidays = new HolidayCalendar([{ startsOn: lastWeek.monday, endsOn: lastWeek.sunday }])
/** values : de la plus ancienne semaine à la semaine choisie. */
const goal = (values: number[], calendar = new HolidayCalendar([])) =>
  new WeeklyGoal({ series: new Map(values.map((value, index) => [week.shift(index - values.length + 1).monday, value])), week, calendar })

test.each([
  ["120 donne 126", [100, 110, 115, 120, 120], 126],
  ["126 quelle que soit l'histoire", [100, 100, 100, 120, 120], 126],
  ["100 donne 105, sans erreur de virgule", [100, 100, 100, 100, 100], 105],
  ["1 donne 2, arrondi au-dessus", [1, 1, 1, 1, 2], 2],
  ["trois semaines mesurées ne suffisent pas", [100, 110, 120], null],
  ["une semaine à zéro n'est pas mesurée", [0, 0, 110, 120, 125], null],
])("objectif de +5 %% : %s", (_title, values, target) => {
  expect(goal(values).target).toBe(target)
})

test("une semaine de vacances n'est ni mesurée ni la semaine comparée", () => {
  const result = goal([100, 100, 100, 100, 100, 999, 120], holidays)
  expect(result.previousWeek?.monday).toBe(week.shift(-2).monday)
  expect(result).toMatchObject({ previousValue: 100, target: 105 })
})

test("le reste est l'écart à l'objectif, jamais négatif", () => {
  const result = goal([100, 100, 100, 100, 100])
  expect([result.missing(100), result.missing(130)]).toEqual([5, 0])
  expect(goal([1, 2]).missing(5)).toBeNull()
})

test("la croissance est la moyenne des variations sur 8 semaines", () => {
  expect(goal([100, 110, 121]).averageGrowth).toBeCloseTo(10, 3)
  expect(goal([100]).averageGrowth).toBeNull()
  expect(goal([0, 0, 120]).averageGrowth).toBeNull()
})

test("la croissance saute une semaine de vacances", () => {
  expect(goal([100, 5, 110], holidays).averageGrowth).toBeCloseTo(10, 3)
})
