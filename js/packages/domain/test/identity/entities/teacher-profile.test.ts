import { expect, test } from "vitest"
import { TeacherProfile } from "../../../src/identity/entities/teacher-profile.ts"

test("l'onboarding est un état persisté", () => {
  expect(new TeacherProfile({ userId: 1, onboardingCompletedAt: new Date("2026-09-25") }).isOnboarded).toBe(true)
  expect(new TeacherProfile({ userId: 1, onboardingCompletedAt: null }).isOnboarded).toBe(false)
})
