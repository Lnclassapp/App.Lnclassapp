import { expect, test } from "vitest"
import { ManageClassroomMembersPolicy } from "../../../src/classroom/policies/manage-classroom-members-policy.ts"
import { actor, classroom, outcome } from "./support.ts"

test.each([
  ["l'enseignant de la classe", actor("teacher"), "ok"],
  ["la direction de son établissement", actor("school_admin", { userId: 5 }), "ok"],
  ["l'équipe", actor("team", { userId: 9, schoolId: null }), "ok"],
  ["un enseignant qui n'y enseigne pas", actor("teacher", { userId: 2 }), "not_found"],
  ["la direction d'un autre établissement", actor("school_admin", { schoolId: 8 }), "not_found"],
  ["une direction sans établissement", actor("school_admin", { schoolId: null }), "not_found"],
  ["son enseignant depuis un autre établissement", actor("teacher", { schoolId: 8 }), "not_found"],
  ["un élève", actor("student"), "forbidden"],
  ["un visiteur", null, "forbidden"],
])("IL-12 : %s", (_who, someone, expected) => {
  expect(outcome(new ManageClassroomMembersPolicy().call({ actor: someone, classroom: classroom() }))).toBe(expected)
})
