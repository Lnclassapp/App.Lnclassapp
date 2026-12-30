import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { User } from "../../../src/identity/entities/user.ts"
import { UpdateSelfPolicy } from "../../../src/identity/policies/update-self-policy.ts"

test("soi-même seulement", () => {
  const target = new User({ id: 3, role: "teacher" })
  const call = (actor: Actor | null) => new UpdateSelfPolicy().call({ actor, target })
  expect(call(new Actor({ userId: 3, role: "teacher" })).ok).toBe(true)
  expect(call(new Actor({ userId: 4, role: "team" }))).toMatchObject({ code: "forbidden" })
  expect(call(null)).toMatchObject({ code: "forbidden" })
})
