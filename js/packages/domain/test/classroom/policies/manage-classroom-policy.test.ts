import { expect, test } from "vitest"
import { ManageClassroomPlanPolicy } from "../../../src/classroom/policies/manage-classroom-plan-policy.ts"
import { ManageClassroomPolicy } from "../../../src/classroom/policies/manage-classroom-policy.ts"
import { actor, outcome } from "./support.ts"

test.each([
  ["une classe", new ManageClassroomPolicy()],
  ["le barème", new ManageClassroomPlanPolicy()],
])("l'équipe seule gère %s, quel que soit le rôle dans l'équipe", (_what, policy) => {
  const teamRoles = [null, "admin", "content", "field"]
  expect(teamRoles.map((teamRole) => outcome(policy.call({ actor: actor("team", { teamRole }) })))).toEqual(Array(4).fill("ok"))
  const others = [actor("student"), actor("teacher"), actor("school_admin"), null]
  expect(others.map((someone) => outcome(policy.call({ actor: someone })))).toEqual(Array(4).fill("forbidden"))
})
