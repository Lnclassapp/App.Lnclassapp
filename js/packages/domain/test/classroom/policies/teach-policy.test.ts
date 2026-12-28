import { expect, test } from "vitest"
import { TeachPolicy } from "../../../src/classroom/policies/teach-policy.ts"
import { actor, classroom, outcome } from "./support.ts"

test.each([
  ["l'enseignant de la classe", actor("teacher"), "ok"],
  ["l'équipe", actor("team", { userId: 9 }), "ok"],
  ["son enseignant depuis un autre établissement", actor("teacher", { schoolId: 8 }), "forbidden: other_school"],
  ["un autre enseignant", actor("teacher", { userId: 2 }), "forbidden"],
  ["un élève", actor("student"), "forbidden"],
  ["la direction", actor("school_admin"), "forbidden"],
  ["un visiteur", null, "forbidden"],
])("%s", (_who, someone, expected) => {
  expect(outcome(new TeachPolicy().call({ actor: someone, classroom: classroom() }))).toBe(expected)
})
