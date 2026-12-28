import { expect, test } from "vitest"
import { SchoolWeek } from "../../../src/analytics/entities/school-week.ts"

test("tout jour donne son lundi, dimanche soir compris", () => {
  const mondays = ["2026-11-30", "2026-12-06", "2026-12-07"].map((date) => SchoolWeek.containing(date).monday)
  expect(mondays).toEqual(["2026-11-30", "2026-11-30", "2026-12-07"])
})

test("la dernière semaine close précède celle d'aujourd'hui, même un lundi", () => {
  expect(SchoolWeek.lastClosed("2026-12-07").monday).toBe("2026-11-30")
  expect(SchoolWeek.lastClosed("2026-12-06").monday).toBe("2026-11-23")
})

test("semaine précédente, jours et dimanche", () => {
  const week = SchoolWeek.containing("2026-12-03")
  expect(week.previous.monday).toBe("2026-11-23")
  expect(week.days).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"])
  expect(week.sunday).toBe("2026-12-06")
  expect(week.toParam()).toBe("2026-11-30")
})

test("le libellé est le lundi, en français", () => {
  expect(SchoolWeek.containing("2026-12-03").label).toBe("Semaine du 30 nov.")
  expect(SchoolWeek.containing("2026-06-03").label).toBe("Semaine du 1 juin")
})

test.each([
  ["un lundi clos", "2026-11-16", "2026-11-16"],
  ["un mercredi n'est pas un lundi", "2026-11-18", "2026-11-30"],
  ["la semaine en cours n'est pas close", "2026-12-07", "2026-11-30"],
  ["au-delà de douze semaines", "2020-01-06", "2026-11-30"],
  ["un texte quelconque", "nonsense", "2026-11-30"],
  ["rien", null, "2026-11-30"],
])("paramètre : %s", (_title, value, monday) => {
  expect(SchoolWeek.fromParam(value, { today: "2026-12-09" }).monday).toBe(monday)
})

test("recent rend les dernières semaines closes, la plus ancienne d'abord", () => {
  const weeks = SchoolWeek.recent(3, { today: "2026-12-09" })
  expect(weeks.map(({ monday }) => monday)).toEqual(["2026-11-16", "2026-11-23", "2026-11-30"])
})
