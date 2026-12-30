import { expect, test } from "vitest"
import { FeatureUsageReadPort } from "../../../src/analytics/ports/feature-usage-read-port.ts"
import { RetentionReadPort } from "../../../src/analytics/ports/retention-read-port.ts"
import { TeacherFunnelReadPort } from "../../../src/analytics/ports/teacher-funnel-read-port.ts"
import { UserUsageReadPort } from "../../../src/analytics/ports/user-usage-read-port.ts"

test("les listes fermées portées par les ports", () => {
  expect(FeatureUsageReadPort.SEGMENTS).toEqual(["students", "teachers"])
  expect(UserUsageReadPort.ROLES).toEqual(["students", "teachers", "school_admins"])
  expect(RetentionReadPort).toEqual({
    POPULATIONS: ["students", "teachers"],
    SPLITS: ["all", "level", "source", "school"],
    COHORTS: 8,
    STEPS: 6,
  })
  expect(TeacherFunnelReadPort.STEPS).toHaveLength(7)
})
