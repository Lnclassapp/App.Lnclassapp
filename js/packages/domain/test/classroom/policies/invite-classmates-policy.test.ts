import { expect, test } from "vitest"
import { InviteClassmatesPolicy } from "../../../src/classroom/policies/invite-classmates-policy.ts"
import { actor, outcome } from "./support.ts"

test("seul un élève invite ses camarades", () => {
  const call = (role: string) => outcome(new InviteClassmatesPolicy().call({ actor: actor(role, { schoolId: null }) }))
  expect(call("student")).toBe("ok")
  expect(["teacher", "school_admin", "team"].map(call)).toEqual(Array(3).fill("forbidden"))
  expect(outcome(new InviteClassmatesPolicy().call({ actor: null }))).toBe("forbidden")
})
