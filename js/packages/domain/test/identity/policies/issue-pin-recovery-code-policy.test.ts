import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { User } from "../../../src/identity/entities/user.ts"
import { IssuePinRecoveryCodePolicy } from "../../../src/identity/policies/issue-pin-recovery-code-policy.ts"

const policy = new IssuePinRecoveryCodePolicy()
const actor = (role: string, { userId = 1, teamRole = role === "team" ? "admin" : (null as string | null) } = {}) =>
  new Actor({ userId, role, teamRole })
const target = (role: string) => new User({ id: 2, role })
const allowed = (by: Actor | null, role: string, teachesTarget = false) => {
  const result = policy.call({ actor: by, target: target(role), teachesTarget })
  return result.ok || result.code
}

test("l'enseignant récupère un élève qu'il enseigne", () => {
  expect(allowed(actor("teacher"), "student", true)).toBe(true)
})

test("l'enseignant ne récupère ni un élève d'ailleurs ni un autre enseignant", () => {
  expect(allowed(actor("teacher"), "student")).toBe("forbidden")
  expect(allowed(actor("teacher"), "teacher", true)).toBe("forbidden")
})

test("l'équipe admin récupère tout compte sauf le sien", () => {
  for (const role of User.ROLES) expect(allowed(actor("team"), role), role).toBe(true)
  expect(allowed(actor("team", { userId: 2 }), "team")).toBe("forbidden")
})

// ADR-0038 : le Terrain émet le code des comptes de l'école, jamais celui d'un membre de l'équipe (B-001).
test("le Terrain récupère élève, enseignant et direction, jamais un membre de l'équipe", () => {
  for (const role of ["student", "teacher", "school_admin"]) expect(allowed(actor("team", { teamRole: "field" }), role), role).toBe(true)
  expect(allowed(actor("team", { teamRole: "field" }), "team")).toBe("forbidden")
  expect(allowed(actor("team", { userId: 2, teamRole: "field" }), "team")).toBe("forbidden")
})

test("le Contenu ne récupère aucun compte (ADR-0038, B-001)", () => {
  for (const role of User.ROLES) expect(allowed(actor("team", { teamRole: "content" }), role), role).toBe("forbidden")
})

test("refuse élève, direction et anonyme", () => {
  expect(allowed(actor("student"), "student", true)).toBe("forbidden")
  expect(allowed(actor("school_admin"), "student")).toBe("forbidden")
  expect(allowed(null, "student")).toBe("forbidden")
})

test("par défaut, l'enseignant n'enseigne pas la cible", () => {
  expect(policy.call({ actor: actor("teacher"), target: target("student") })).toMatchObject({ code: "forbidden" })
})
