import { expect, test } from "vitest"
import { UserActivityLabel } from "../../../src/analytics/entities/user-activity-label.ts"

test.each([
  ["un fait connu garde son nom", "exercise_completed", "exercise_completed"],
  ["active_day est caché", "active_day", null],
  ["un fait inconnu est « other »", "something_new", "other"],
  ["sans nom aussi", null, "other"],
])("%s", (_title, name, key) => {
  expect(UserActivityLabel.key(name)).toBe(key)
})
