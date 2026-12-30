import { expect, test } from "vitest"
import { Feature } from "../../../src/analytics/entities/feature.ts"

test("les fonctionnalités sont les sept de l'écran", () => {
  expect(Feature.ALL).toEqual([
    "assignments",
    "practice",
    "revision_sheets",
    "study_rooms",
    "offline_copies",
    "notifications",
    "announcements",
  ])
})

test("une fonctionnalité se reconnaît à sa clé, rien d'autre", () => {
  expect(["practice", "study_rooms", "billing", null, ["practice"]].map((value) => Feature.isValid(value))).toEqual([
    true,
    true,
    false,
    false,
    false,
  ])
})
