import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { RegisterSchoolStaffPolicy } from "../../../src/identity/policies/register-school-staff-policy.ts"

test("autorise le visiteur anonyme", () => {
  expect(new RegisterSchoolStaffPolicy().call({ actor: null }).ok).toBe(true)
})

test.each(["student", "teacher", "school_admin", "team"])("refuse tout acteur connecté : %s", (role) => {
  const result = new RegisterSchoolStaffPolicy().call({ actor: new Actor({ userId: 1, role }) })
  expect(result).toMatchObject({ code: "forbidden", errors: { base: ["already_signed_in"] } })
})
