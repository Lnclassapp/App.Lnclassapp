import { expect, test } from "vitest"
import { DeclareTeachingPolicy } from "../../../src/classroom/policies/declare-teaching-policy.ts"
import { actor, classroom, outcome } from "./support.ts"

test.each([
  ["un enseignant de l'école", actor("teacher"), "active", "ok"],
  ["d'une autre école", actor("teacher", { schoolId: 6 }), "active", "forbidden: other_school"],
  ["sans école", actor("teacher", { schoolId: null }), "active", "forbidden: other_school"],
  ["classe archivée", actor("teacher"), "archived", "forbidden: classroom_archived"],
  ["l'équipe", actor("team"), "active", "forbidden"],
  ["un visiteur", null, "active", "forbidden"],
])("%s", (_who, someone, status, expected) => {
  expect(outcome(new DeclareTeachingPolicy().call({ actor: someone, classroom: classroom({ status }) }))).toBe(expected)
})
