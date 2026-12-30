import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { JoinRequest } from "../../../src/school/entities/join-request.ts"
import { School } from "../../../src/school/entities/school.ts"
import { VouchPolicy } from "../../../src/school/policies/vouch-policy.ts"
import { failure } from "../../../src/shared/result.ts"

const request = new JoinRequest({ id: 5, publicId: "req-5", teacherId: 41, schoolId: 31, status: "pending", teacherName: "Awa" })
const school = (status = "active") => new School({ id: 31, status })
const teacher = (userId = 7, schoolId: number | null = 31) => new Actor({ userId, role: "teacher", schoolId })
const call = (actor: Actor | null, fact: School | null) => new VouchPolicy().call({ actor, request, school: fact })

test("CP-13 : autorise un enseignant du même établissement actif", () => {
  expect(call(teacher(), school()).ok).toBe(true)
})

test.each([
  ["un autre établissement", teacher(7, 32), school()],
  ["un établissement non actif", teacher(), school("inactive")],
  ["le demandeur lui-même", teacher(41), school()],
  ["un enseignant sans établissement", teacher(7, null), school()],
  ["un établissement introuvable", teacher(), null],
  ["l'équipe, qui valide depuis la fiche", new Actor({ userId: 7, role: "team", teamRole: "admin", schoolId: 31 }), school()],
  ["un élève", new Actor({ userId: 7, role: "student", schoolId: 31 }), school()],
  ["un anonyme", null, school()],
])("CP-13 : refuse %s", (_title, actor, fact) => {
  expect(call(actor, fact)).toEqual(failure("forbidden"))
})
