import { expect, test } from "vitest"
import { SessionDays } from "../../../src/classroom/entities/session-days.ts"

const MONDAY = "2026-10-05"
const days = (...weekdays: (number | string)[]) => new SessionDays({ weekdays })

test.each([
  [MONDAY, "2026-10-08"],
  ["2026-10-08", "2026-10-12"],
  ["2026-10-11", "2026-10-12"],
  ["2026-10-06", "2026-10-08"],
])("lundi et jeudi : assigné le %s, à rendre le %s", (assigned, due) => {
  expect(days(1, 4).nextAfter(assigned)).toBe(due)
})

test("un seul jour (mercredi), assigné mercredi : la semaine d'après, jamais le jour même", () => {
  expect(days(3).nextAfter("2026-10-07")).toBe("2026-10-14")
})

test("sans jours, pas d'échéance", () => {
  expect(days().nextAfter(MONDAY)).toBeNull()
  expect(days().isNone).toBe(true)
  expect(days(5).isNone).toBe(false)
})

test("les jours sont triés, dédoublonnés, lus depuis des chaînes, et figés", () => {
  const { weekdays } = days("4", 1, 4)
  expect(weekdays).toEqual([1, 4])
  expect(Object.isFrozen(weekdays)).toBe(true)
  expect(new SessionDays({ weekdays: null }).weekdays).toEqual([])
})

test.each([[[6]], [[7]], [[0]], [[1, 7]], [["lundi"]]])("%j lève : samedi, dimanche, jour 0 ou valeur illisible", (weekdays) => {
  expect(() => new SessionDays({ weekdays })).toThrow()
})

test("les jours vont du lundi au vendredi", () => {
  expect(SessionDays.WEEKDAYS).toEqual([1, 2, 3, 4, 5])
})

test("après un vendredi, la séance suivante saute la fin de semaine", () => {
  expect(days(1, 2, 3, 4, 5).nextAfter("2026-10-09")).toBe("2026-10-12")
})
