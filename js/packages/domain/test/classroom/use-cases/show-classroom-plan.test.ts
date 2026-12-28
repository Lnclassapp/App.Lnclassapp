import { expect, it } from "vitest"
import { ManageClassroomPlanPolicy } from "../../../src/classroom/policies/manage-classroom-plan-policy.ts"
import { ShowClassroomPlan } from "../../../src/classroom/use-cases/show-classroom-plan.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { actor, codeOf, FakeClassroomPlan, referential, taxonomyOf, unwrap } from "../fakes.ts"

const { lookup, plan } = referential()
const show = (by: Actor | null) =>
  new ShowClassroomPlan({
    classroomPlan: new FakeClassroomPlan(plan),
    taxonomy: taxonomyOf(lookup),
    policy: new ManageClassroomPlanPolicy(),
  }).call({ actor: by })

it("l'équipe lit la feuille du barème", async () => {
  const sheet = unwrap(await show(actor({ userId: 7, role: "team", teamRole: "field" })))
  expect(sheet.lines).toHaveLength(14)
  expect(sheet.totals).toEqual({ public: { first: 28, both: 77 }, private: { first: 12, both: 38 } })
})

it("tout autre est refusé", async () => {
  expect(codeOf(await show(actor({ userId: 7, role: "teacher", schoolId: 1 })))).toBe("forbidden")
  expect(codeOf(await show(null))).toBe("forbidden")
})
