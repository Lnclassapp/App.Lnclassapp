import { describe, expect, it } from "vitest"
import { ActivateCardPolicy } from "../../../src/billing/policies/activate-card-policy.ts"
import { ManageBillingPolicy } from "../../../src/billing/policies/manage-billing-policy.ts"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { AuditAction } from "../../../src/identity/entities/audit-action.ts"
import { DIRECTION, refusal, STUDENT, TEACHER, TEAM } from "../fakes.ts"

describe("droits de la caisse", () => {
  it.each(["admin", "content", "field"])("l'équipe gère la caisse, quel que soit son sous-rôle : %s", (teamRole) => {
    const actor = new Actor({ userId: 1, role: "team", teamRole })
    expect(new ManageBillingPolicy().call({ actor })).toEqual({ ok: true, value: actor })
  })

  it.each([STUDENT, TEACHER, DIRECTION, null])("les autres rôles et l'anonyme ne gèrent pas la caisse", (actor) => {
    expect(refusal(new ManageBillingPolicy().call({ actor }))).toEqual(["forbidden", {}])
  })

  it("seul l'élève active une carte", () => {
    expect(new ActivateCardPolicy().call({ actor: STUDENT })).toEqual({ ok: true, value: STUDENT })
    for (const actor of [TEACHER, DIRECTION, TEAM, null])
      expect(refusal(new ActivateCardPolicy().call({ actor }))).toEqual(["forbidden", {}])
  })

  it("le journal d'audit connaît les actions de la caisse", () => {
    for (const action of ["relay_point_saved", "card_batch_created", "card_activated", "card_cancelled", "remittance_recorded"])
      expect(AuditAction.isValid(`billing.${action}`)).toBe(true)
  })
})
