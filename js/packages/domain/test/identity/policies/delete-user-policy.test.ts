import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { User } from "../../../src/identity/entities/user.ts"
import { DeleteUserPolicy } from "../../../src/identity/policies/delete-user-policy.ts"

const policy = new DeleteUserPolicy()
const team = (teamRole: string) => new Actor({ userId: 1, role: "team", teamRole })
const user = (role: string, teamRole: string | null = null) => new User({ id: 2, role, teamRole })

test("l'équipe seule", () => {
  expect(policy.call({ actor: team("admin") }).ok).toBe(true)
  for (const role of ["student", "teacher", "school_admin"])
    expect(policy.call({ actor: new Actor({ userId: 1, role }) }), role).toMatchObject({ code: "forbidden" })
  expect(policy.call({ actor: null })).toMatchObject({ code: "forbidden" })
})

// ADR-0038 : « Anonymiser un compte » est réservé à admin ; le geste est irréversible.
test.each(["content", "field"])("un membre %s de l'équipe est refusé", (teamRole) => {
  expect(policy.call({ actor: team(teamRole) })).toMatchObject({ code: "forbidden" })
  expect(policy.call({ actor: team(teamRole), target: user("student") })).toMatchObject({ code: "forbidden" })
})

test("un compte élève seulement : enseignant, direction et équipe sont refusés", () => {
  expect(policy.call({ actor: team("admin"), target: user("student") }).ok).toBe(true)
  for (const target of [user("teacher"), user("school_admin"), user("team", "content")])
    expect(policy.call({ actor: team("admin"), target }), target.role).toMatchObject({ code: "forbidden" })
  expect(policy.call({ actor: new Actor({ userId: 2, role: "student" }), target: user("student") })).toMatchObject({ code: "forbidden" })
})
