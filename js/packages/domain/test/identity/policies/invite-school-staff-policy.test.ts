import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { InviteSchoolStaffPolicy } from "../../../src/identity/policies/invite-school-staff-policy.ts"

// DS-04, ADR-0065 : un membre admin ou field de l'équipe invite la direction d'un établissement ; personne d'autre.
const call = (actor: Actor | null) => new InviteSchoolStaffPolicy().call({ actor })

test.each(["admin", "field"])("autorise un membre %s de l'équipe", (teamRole) => {
  expect(call(new Actor({ userId: 1, role: "team", teamRole })).ok).toBe(true)
})

test.each([
  ["un membre content", new Actor({ userId: 1, role: "team", teamRole: "content" })],
  ["une direction", new Actor({ userId: 1, role: "school_admin", schoolId: 2 })],
  ["un enseignant", new Actor({ userId: 1, role: "teacher", schoolId: 2 })],
  ["un élève", new Actor({ userId: 1, role: "student" })],
  ["le visiteur", null],
])("refuse %s", (_, actor) => {
  expect(call(actor)).toMatchObject({ code: "forbidden" })
})
