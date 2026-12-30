import { describe, expect, it } from "vitest"
import { ManageCrmPolicy } from "../../../src/crm/policies/manage-crm-policy.ts"
import { DIRECTION, refusal, STUDENT, TEACHER } from "../../billing/fakes.ts"
import { CONTENT, member } from "../fakes.ts"

const call = (actor: Parameters<ManageCrmPolicy["call"]>[0]["actor"]) => new ManageCrmPolicy().call({ actor })

describe("ManageCrmPolicy", () => {
  it.each(["admin", "field"])("un membre %s de l'équipe est admis", (teamRole) => {
    const actor = member(teamRole)
    expect(call(actor)).toEqual({ ok: true, value: actor })
  })

  it.each([CONTENT, TEACHER, STUDENT, DIRECTION, null])("content, enseignant, élève, direction et visiteur sont refusés", (actor) => {
    expect(refusal(call(actor))).toEqual(["forbidden", {}])
  })
})
