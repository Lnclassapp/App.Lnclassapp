import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { ManageSchoolHolidaysPolicy } from "../../../src/school/policies/manage-school-holidays-policy.ts"
import { ManageSchoolPolicy } from "../../../src/school/policies/manage-school-policy.ts"
import { ReadIndicatorsPolicy } from "../../../src/school/policies/read-indicators-policy.ts"
import { failure } from "../../../src/shared/result.ts"

// ADR-0062, 0038 : le référentiel et le pilotage sont réservés à l'équipe, ses trois sous-rôles compris.
test.each([[ManageSchoolPolicy], [ManageSchoolHolidaysPolicy], [ReadIndicatorsPolicy]])("%o : l'équipe, et elle seule", (Policy) => {
  const policy = new Policy()
  for (const teamRole of ["admin", "content", "field"]) {
    expect(policy.call({ actor: new Actor({ userId: 1, role: "team", teamRole }) }).ok, teamRole).toBe(true)
  }
  for (const role of ["student", "teacher", "school_admin"]) {
    expect(policy.call({ actor: new Actor({ userId: 1, role }) }), role).toEqual(failure("forbidden"))
  }
  expect(policy.call({ actor: null })).toEqual(failure("forbidden"))
})
