import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { User } from "../../../src/identity/entities/user.ts"
import { ResetSecondFactorPolicy } from "../../../src/identity/policies/reset-second-factor-policy.ts"

const admin = (userId = 1) => new Actor({ userId, role: "team", teamRole: "admin" })
const target = (role: string) => new User({ id: 2, role })
const call = (actor: Actor | null, on: User | null) => new ResetSecondFactorPolicy().call({ actor, target: on })

test("un membre admin de l'équipe réinitialise un autre membre, quel que soit son sous-rôle", () => {
  expect(call(admin(), target("team")).ok).toBe(true)
})

test("un compte seulement décrit, sans id, suffit pour montrer le geste", () => {
  expect(new ResetSecondFactorPolicy().call({ actor: admin(), target: { id: null, isTeam: true } }).ok).toBe(true)
})

test("sans cible, même l'admin est refusé", () => {
  expect(call(admin(), null)).toMatchObject({ code: "forbidden" })
})

// B-001 : un membre content ou field ne réinitialise pas le second facteur d'un admin (prise de compte).
test.each(["content", "field"])("refuse le sous-rôle %s, même pour viser un admin", (teamRole) => {
  expect(call(new Actor({ userId: 1, role: "team", teamRole }), target("team"))).toMatchObject({ code: "forbidden" })
})

test("refuse soi-même, une cible hors équipe, les autres rôles et l'anonyme", () => {
  expect(call(admin(2), target("team"))).toMatchObject({ code: "forbidden" })
  expect(call(admin(), target("teacher"))).toMatchObject({ code: "forbidden" })
  expect(call(new Actor({ userId: 1, role: "teacher" }), target("team"))).toMatchObject({ code: "forbidden" })
  expect(call(null, target("team"))).toMatchObject({ code: "forbidden" })
})
