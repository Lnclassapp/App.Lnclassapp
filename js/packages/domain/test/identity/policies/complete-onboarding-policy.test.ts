import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { CompleteOnboardingPolicy } from "../../../src/identity/policies/complete-onboarding-policy.ts"

test("un enseignant seulement", () => {
  const policy = new CompleteOnboardingPolicy()
  expect(policy.call({ actor: new Actor({ userId: 3, role: "teacher", schoolId: 1 }) }).ok).toBe(true)
  for (const actor of [new Actor({ userId: 4, role: "team" }), new Actor({ userId: 5, role: "student" }), null])
    expect(policy.call({ actor })).toMatchObject({ code: "forbidden" })
})
