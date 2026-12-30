import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { InviteColleaguePolicy } from "../../../src/identity/policies/invite-colleague-policy.ts"
import { School } from "../../../src/school/entities/school.ts"

// CP-07 (ADR-0063) : seul un enseignant dont l'établissement est actif invite un collègue.
const school = (status = "active", id = 31) => new School({ id, status })
const teacher = (schoolId: number | null = 31) => new Actor({ userId: 7, role: "teacher", schoolId })
const call = (actor: Actor | null, fact: School | null) => new InviteColleaguePolicy().call({ actor, school: fact })

test("autorise l'enseignant de son établissement principal actif", () => {
  expect(call(teacher(), school()).ok).toBe(true)
})

test.each([
  ["un établissement en brouillon", teacher(), school("draft")],
  ["un établissement désactivé", teacher(), school("inactive")],
  ["un enseignant sans école", teacher(null), null],
  ["une autre école", teacher(), school("active", 32)],
  ["une école absente", teacher(), null],
  ["un élève", new Actor({ userId: 7, role: "student", schoolId: 31 }), school()],
  ["une direction", new Actor({ userId: 7, role: "school_admin", schoolId: 31 }), school()],
  ["l'équipe", new Actor({ userId: 7, role: "team", teamRole: "admin", schoolId: 31 }), school()],
  ["l'anonyme", null, null],
])("refuse %s", (_, actor, fact) => {
  expect(call(actor, fact)).toMatchObject({ code: "forbidden" })
})
