import { expect, test } from "vitest"
import { FollowAssignmentPolicy } from "../../../src/classroom/policies/follow-assignment-policy.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { actor, classroom, outcome } from "./support.ts"

const call = (
  someone: Actor | null,
  { status = "active", assignmentMaterialId = 11 as number | null, teacherMaterialIds = [11] as (number | null)[] | null } = {},
) =>
  outcome(new FollowAssignmentPolicy().call({ actor: someone, classroom: classroom({ status }), assignmentMaterialId, teacherMaterialIds }))

test("refuse son enseignant quand un autre de ses établissements est courant", () => {
  expect(call(actor("teacher", { schoolId: 8 }))).toBe("forbidden: other_school")
})

test.each(["active", "archived"])("l'enseignant de la classe et l'équipe suivent l'exercice, classe %s", (status) => {
  expect(call(actor("teacher"), { status })).toBe("ok")
  expect(call(actor("team", { userId: 9 }), { status })).toBe("ok")
})

test.each([
  ["une autre matière", { teacherMaterialIds: [12] }],
  ["aucune matière déclarée", { teacherMaterialIds: [] }],
  ["matières inconnues", { teacherMaterialIds: null }],
  ["devoir sans matière lisible", { assignmentMaterialId: null, teacherMaterialIds: [null] }],
])("refuse l'enseignant de la classe : %s", (_title, options) => {
  expect(call(actor("teacher"), options)).toBe("forbidden")
})

test("l'équipe garde le suivi sans matière déclarée", () => {
  expect(call(actor("team"), { assignmentMaterialId: null, teacherMaterialIds: [] })).toBe("ok")
})

test.each([
  ["un élève", actor("student")],
  ["un autre enseignant", actor("teacher", { userId: 2 })],
  ["la direction", actor("school_admin")],
  ["un visiteur", null],
])("refuse %s", (_who, someone) => {
  expect(call(someone)).toBe("forbidden")
})
