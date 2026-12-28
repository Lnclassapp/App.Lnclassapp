import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { RecordAppOpenPolicy } from "../../../src/identity/policies/record-app-open-policy.ts"

// ADR-0028, ADR-0082 §4.3-§4.4 : seuls l'élève et l'enseignant, que le pilotage compte, laissent une trace d'ouverture.
const call = (role: string) =>
  new RecordAppOpenPolicy().call({ actor: new Actor({ userId: 7, role, teamRole: role === "team" ? "admin" : null, schoolId: 31 }) })

test.each(["student", "teacher"])("autorise %s", (role) => {
  expect(call(role).ok).toBe(true)
})

test("refuse l'anonyme", () => {
  expect(new RecordAppOpenPolicy().call({ actor: null })).toMatchObject({ code: "forbidden" })
})

test.each(["school_admin", "team"])("refuse %s", (role) => {
  expect(call(role)).toMatchObject({ code: "forbidden" })
})
