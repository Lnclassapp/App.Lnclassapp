import { expect, test } from "vitest"
import { SetSessionDaysPolicy } from "../../../src/classroom/policies/set-session-days-policy.ts"
import { actor, classroom, outcome } from "./support.ts"

test.each([
  ["l'enseignant de la classe", actor("teacher"), "active", "ok"],
  ["lui, depuis un autre établissement", actor("teacher", { schoolId: 8 }), "active", "forbidden: other_school"],
  ["lui, classe archivée", actor("teacher"), "archived", "forbidden: classroom_archived"],
  ["l'équipe, qui n'a pas de jours", actor("team"), "active", "forbidden"],
  ["un autre enseignant", actor("teacher", { userId: 2 }), "active", "forbidden"],
  ["un élève", actor("student"), "active", "forbidden"],
  ["la direction", actor("school_admin"), "active", "forbidden"],
  ["un visiteur", null, "active", "forbidden"],
])("%s", (_who, someone, status, expected) => {
  expect(outcome(new SetSessionDaysPolicy().call({ actor: someone, classroom: classroom({ status }) }))).toBe(expected)
})
