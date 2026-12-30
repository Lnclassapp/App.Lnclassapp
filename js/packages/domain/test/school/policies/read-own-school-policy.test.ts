import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { ReadOwnSchoolPolicy } from "../../../src/school/policies/read-own-school-policy.ts"
import { failure } from "../../../src/shared/result.ts"

const policy = new ReadOwnSchoolPolicy()

test("autorise la direction rattachée à un établissement", () => {
  expect(policy.call({ actor: new Actor({ userId: 1, role: "school_admin", schoolId: 7 }) }).ok).toBe(true)
})

test("DS-11 : refuse élève, enseignant, équipe, direction sans établissement et anonyme", () => {
  const refused = [
    new Actor({ userId: 1, role: "student" }),
    new Actor({ userId: 1, role: "teacher", schoolId: 7 }),
    new Actor({ userId: 1, role: "team", teamRole: "admin" }),
    new Actor({ userId: 1, role: "school_admin" }),
    null,
  ]
  for (const actor of refused) expect(policy.call({ actor }), actor?.role).toEqual(failure("forbidden"))
})
