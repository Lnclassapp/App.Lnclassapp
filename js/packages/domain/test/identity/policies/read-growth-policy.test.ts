import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { ReadGrowthPolicy } from "../../../src/identity/policies/read-growth-policy.ts"

// CP-18 (ADR-0063).
const call = (actor: Actor | null) => new ReadGrowthPolicy().call({ actor })

test.each(["admin", "content", "field"])("autorise l'équipe, sous-rôle %s", (teamRole) => {
  expect(call(new Actor({ userId: 1, role: "team", teamRole })).ok).toBe(true)
})

test("refuse élève, enseignant, direction et anonyme", () => {
  for (const role of ["student", "teacher", "school_admin"])
    expect(call(new Actor({ userId: 1, role })), role).toMatchObject({ code: "forbidden" })
  expect(call(null)).toMatchObject({ code: "forbidden" })
})
