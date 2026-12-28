import { expect, test } from "vitest"
import { WeeklyStreak } from "../../../src/classroom/entities/weekly-streak.ts"

const TODAY = "2026-12-09"
const week = (last: number) => Array.from({ length: last - 6 }, (_, index) => `2026-12-${String(index + 7).padStart(2, "0")}`)

test.each([
  ["deux exercices le même jour comptent un jour", [TODAY, TODAY], 1],
  ["le dimanche d'avant est dehors", ["2026-12-06"], 0],
  ["le lundi est dedans", ["2026-12-07"], 1],
  ["le dimanche de la semaine aussi", ["2026-12-07", "2026-12-13"], 2],
  ["le lundi d'après est dehors", ["2026-12-14"], 0],
])("%s", (_title, worked, expected) => {
  expect(WeeklyStreak.fromDays(worked, { today: TODAY }).days).toBe(expected)
})

test("rien à montrer à zéro jour ; visible dès le premier", () => {
  expect(WeeklyStreak.fromDays([], { today: TODAY }).isVisible).toBe(false)
  expect(WeeklyStreak.fromDays([TODAY], { today: TODAY }).isVisible).toBe(true)
})

test("les cinq segments se remplissent jusqu'à l'objectif ; au-delà, le nombre dit vrai", () => {
  expect(WeeklyStreak.GOAL).toBe(5)
  expect(WeeklyStreak.fromDays(week(9), { today: TODAY })).toMatchObject({ days: 3, filled: 3 })
  expect(WeeklyStreak.fromDays(week(13), { today: TODAY })).toMatchObject({ days: 7, filled: 5 })
})
