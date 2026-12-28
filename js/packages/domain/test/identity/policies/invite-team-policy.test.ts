import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { InviteTeamPolicy } from "../../../src/identity/policies/invite-team-policy.ts"

const call = (actor: Actor | null) => new InviteTeamPolicy().call({ actor })

test("autorise un admin de l'équipe", () => {
  expect(call(new Actor({ userId: 1, role: "team", teamRole: "admin" })).ok).toBe(true)
})

test("refuse les autres sous-rôles, les autres rôles et l'anonyme", () => {
  expect(call(new Actor({ userId: 1, role: "team", teamRole: "content" }))).toMatchObject({ code: "forbidden" })
  expect(call(new Actor({ userId: 1, role: "teacher" }))).toMatchObject({ code: "forbidden" })
  expect(call(new Actor({ userId: 1, role: "student" }))).toMatchObject({ code: "forbidden" })
  expect(call(null)).toMatchObject({ code: "forbidden" })
})
