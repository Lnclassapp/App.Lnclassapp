import { expect, test } from "vitest"
import { PrintSchoolPostersPolicy } from "../../../src/classroom/policies/print-school-posters-policy.ts"
import { actor, outcome, SCHOOL_ID } from "./support.ts"

test.each([
  ["l'équipe, tout établissement", actor("team", { userId: 9, schoolId: null }), "ok"],
  ["la direction, le sien", actor("school_admin"), "ok"],
  ["une autre direction", actor("school_admin", { schoolId: 8 }), "not_found"],
  ["une direction sans établissement", actor("school_admin", { schoolId: null }), "not_found"],
  ["un enseignant de l'établissement", actor("teacher"), "not_found"],
  ["un élève", actor("student"), "forbidden"],
  ["un visiteur", null, "forbidden"],
])("le kit d'affiches : %s", (_who, someone, expected) => {
  expect(outcome(new PrintSchoolPostersPolicy().call({ actor: someone, school: { id: SCHOOL_ID } }))).toBe(expected)
})
