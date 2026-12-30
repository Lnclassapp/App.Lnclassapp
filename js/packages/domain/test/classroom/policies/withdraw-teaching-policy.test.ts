import { expect, test } from "vitest"
import { WithdrawTeachingPolicy } from "../../../src/classroom/policies/withdraw-teaching-policy.ts"
import { actor, classroom, outcome } from "./support.ts"

test.each([
  ["un enseignant de l'école", actor("teacher"), "active", "ok"],
  ["classe archivée aussi", actor("teacher"), "archived", "ok"],
  ["d'une autre école", actor("teacher", { schoolId: 6 }), "active", "forbidden: other_school"],
  ["sans école", actor("teacher", { schoolId: null }), "active", "forbidden: other_school"],
  ["l'équipe", actor("team"), "active", "forbidden"],
  ["un visiteur", null, "active", "forbidden"],
])("%s", (_who, someone, status, expected) => {
  expect(outcome(new WithdrawTeachingPolicy().call({ actor: someone, classroom: classroom({ status }) }))).toBe(expected)
})
