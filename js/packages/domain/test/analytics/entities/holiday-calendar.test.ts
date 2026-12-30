import { expect, test } from "vitest"
import { HolidayCalendar } from "../../../src/analytics/entities/holiday-calendar.ts"
import { SchoolWeek } from "../../../src/analytics/entities/school-week.ts"

const isHoliday = (monday: string, ...periods: [string, string][]) =>
  new HolidayCalendar(periods.map(([startsOn, endsOn]) => ({ startsOn, endsOn }))).isHolidayWeek(SchoolWeek.containing(monday))

test.each([
  ["2026-12-14", false],
  ["2026-12-21", true],
  ["2026-12-28", true],
  ["2027-01-04", false],
])("vacances du 21 déc. au 3 janv. : la semaine du %s en est une, %s", (monday, expected) => {
  expect(isHoliday(monday, ["2026-12-21", "2027-01-03"])).toBe(expected)
})

test("trois jours ouvrés sur cinq suffisent, deux non", () => {
  expect(isHoliday("2026-12-07", ["2026-12-09", "2026-12-11"])).toBe(true)
  expect(isHoliday("2026-12-07", ["2026-12-10", "2026-12-11"])).toBe(false)
})

test("la fin de semaine ne compte pas", () => {
  expect(isHoliday("2026-12-07", ["2026-12-04", "2026-12-13"])).toBe(true)
  expect(isHoliday("2026-11-30", ["2026-12-04", "2026-12-13"])).toBe(false)
})

test("les jours de deux périodes s'ajoutent", () => {
  expect(isHoliday("2026-12-07", ["2026-12-07", "2026-12-07"], ["2026-12-09", "2026-12-10"])).toBe(true)
})

test("un calendrier vide n'a pas de semaine de vacances", () => {
  expect(isHoliday("2026-12-21")).toBe(false)
})
