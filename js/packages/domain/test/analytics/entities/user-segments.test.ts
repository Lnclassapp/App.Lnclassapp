import { expect, test } from "vitest"
import { UserSegments } from "../../../src/analytics/entities/user-segments.ts"

test("les cinq segments et leurs seuils sont figés", () => {
  expect(UserSegments.SEGMENTS).toEqual(["new_7d", "active", "inactive_14d", "never_active", "heavy"])
  expect(UserSegments).toMatchObject({ HEAVY_DAYS: 10, ACTIVE_WINDOW: 7, INACTIVE_AFTER: 14, NEW_WINDOW: 7, NEVER_ACTIVE_MAX_AGE: 90 })
})

test("parse rend un segment connu", () => {
  expect(UserSegments.SEGMENTS.map(UserSegments.parse)).toEqual(UserSegments.SEGMENTS)
})

test.each([["admin"], [""], [null], [["heavy"]], [{ a: "b" }]])("parse rend null pour %j", (text) => {
  expect(UserSegments.parse(text)).toBeNull()
})
