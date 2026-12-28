import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { EraseAuditIpsPolicy } from "../../../src/identity/policies/erase-audit-ips-policy.ts"

test("le système seul efface les adresses IP", () => {
  expect(new EraseAuditIpsPolicy().call({ actor: null }).ok).toBe(true)
})

test.each([
  ["team", "admin"],
  ["school_admin", null],
  ["teacher", null],
  ["student", null],
])("toute personne connectée est refusée : %s", (role, teamRole) => {
  expect(new EraseAuditIpsPolicy().call({ actor: new Actor({ userId: 1, role, teamRole }) })).toMatchObject({ code: "forbidden" })
})
