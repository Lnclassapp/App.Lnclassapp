import { expect, test } from "vitest"
import type { ClassroomFields } from "../../../src/classroom/entities/classroom.ts"
import { JoinPolicy } from "../../../src/classroom/policies/join-policy.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { actor, classroom, outcome } from "./support.ts"

type Options = { someone?: Actor | null; viaLink?: boolean; removed?: boolean }
const call = ({ someone = null, viaLink = false, removed = false }: Options = {}, changes: ClassroomFields = {}) =>
  outcome(
    new JoinPolicy().call({
      actor: someone,
      classroom: classroom({ name: "3ème 1", activeStudentsCount: 10, ...changes }),
      viaLink,
      removed,
    }),
  )

test("IL-01, IL-08 : un visiteur ou un élève entre dans une classe active, par la cascade ou par le lien", () => {
  expect([call(), call({ viaLink: true }), call({ someone: actor("student") })]).toEqual(["ok", "ok", "ok"])
})

test("IL-03 : aucun enseignant n'est nécessaire", () => {
  expect(call({}, { teacherIds: [] })).toBe("ok")
})

test.each(["teacher", "school_admin", "team"])("%s : refusé, sans raison", (role) => {
  expect(call({ someone: actor(role) })).toBe("forbidden")
})

test("IL-15, IL-16 : un élève retiré est refusé par la cascade, admis par le lien", () => {
  expect(call({ removed: true })).toBe("forbidden: removed_from_classroom")
  expect(call({ removed: true, viaLink: true })).toBe("ok")
})

test.each([true, false])("IL-05 : une classe complète ou archivée refuse les deux voies (lien : %s)", (viaLink) => {
  expect(call({ viaLink }, { activeStudentsCount: 80 })).toBe("forbidden: classroom_full")
  expect(call({ viaLink }, { status: "archived" })).toBe("forbidden: classroom_archived")
})
