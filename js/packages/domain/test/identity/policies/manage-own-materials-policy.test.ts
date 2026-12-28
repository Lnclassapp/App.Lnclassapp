import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { ManageOwnMaterialsPolicy } from "../../../src/identity/policies/manage-own-materials-policy.ts"

// EPM-08 à EPM-10 (ADR-0103 §4.4).
const call = (actor: Actor | null) => new ManageOwnMaterialsPolicy().call({ actor })

test("un enseignant avec un établissement courant est autorisé", () => {
  expect(call(new Actor({ userId: 1, role: "teacher", schoolId: 31 })).ok).toBe(true)
})

test.each([
  ["un enseignant sans établissement", new Actor({ userId: 1, role: "teacher" })],
  ["un élève", new Actor({ userId: 2, role: "student" })],
  ["une direction", new Actor({ userId: 3, role: "school_admin", schoolId: 31 })],
  ["l'équipe", new Actor({ userId: 4, role: "team", teamRole: "admin" })],
  ["un visiteur", null],
])("refuse %s", (_, actor) => {
  expect(call(actor)).toMatchObject({ code: "forbidden" })
})
