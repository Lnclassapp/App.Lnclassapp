import { expect, test } from "vitest"
import { ManageStudyRoomPilotPolicy } from "../../../src/classroom/policies/manage-study-room-pilot-policy.ts"
import { actor, outcome } from "./support.ts"

test.each([
  ["un admin de l'équipe", actor("team", { teamRole: "admin" }), "ok"],
  ["un membre non admin", actor("team", { teamRole: "field" }), "forbidden"],
  ["un enseignant", actor("teacher", { userId: 2 }), "forbidden"],
  ["un visiteur", null, "forbidden"],
])("cibler le pilote : %s", (_who, someone, expected) => {
  expect(outcome(new ManageStudyRoomPilotPolicy().call({ actor: someone }))).toBe(expected)
})
