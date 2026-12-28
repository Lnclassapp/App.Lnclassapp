import { expect, test } from "vitest"
import { CockpitRules } from "../../../src/analytics/entities/cockpit-rules.ts"

test("un enseignant est actif par un devoir, un suivi ou une relance", () => {
  expect(CockpitRules.TEACHER_ACTIVITY).toEqual(["active_day", "followup_viewed", "reminder_sent"])
  expect(CockpitRules.isTeacherActivity("reminder_sent")).toBe(true)
  expect(CockpitRules.isTeacherActivity("login_succeeded")).toBe(false)
})

test("un élève est apprenant par un exercice terminé", () => {
  expect(CockpitRules.LEARNER_EVENT).toBe("exercise_completed")
})

test("les constantes du Cockpit", () => {
  expect(CockpitRules).toMatchObject({
    ACTIVE_CLASS_MIN_LEARNERS: 5,
    WEEKLY_GROWTH_GOAL: 0.05,
    BASELINE_WEEKS: 4,
    TEACHER_ACTIVITY_SINCE: "2026-12-09",
  })
})
