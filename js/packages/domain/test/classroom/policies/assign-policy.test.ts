import { expect, test } from "vitest"
import { AssignPolicy } from "../../../src/classroom/policies/assign-policy.ts"
import { actor, classroom, outcome } from "./support.ts"

test.each([
  ["l'enseignant de la classe", actor("teacher"), "active", "ok"],
  ["l'équipe", actor("team", { userId: 9 }), "active", "ok"],
  ["son enseignant, classe archivée", actor("teacher"), "archived", "forbidden: classroom_archived"],
  ["l'équipe, classe archivée", actor("team", { userId: 9 }), "archived", "forbidden: classroom_archived"],
  ["un autre enseignant", actor("teacher", { userId: 2 }), "active", "forbidden"],
  ["un visiteur", null, "active", "forbidden"],
])("%s", (_who, someone, status, expected) => {
  expect(outcome(new AssignPolicy().call({ actor: someone, classroom: classroom({ status }) }))).toBe(expected)
})
