import { expect, test } from "vitest"
import { Assignable } from "../../../src/classroom/entities/assignable.ts"
import { Assignment, type AssignmentFields } from "../../../src/classroom/entities/assignment.ts"

const build = (changes: Partial<AssignmentFields> = {}) =>
  new Assignment({
    id: 1,
    publicId: "p",
    classroomId: 2,
    assignable: new Assignable({ type: "Exercise", id: 1, key: "Xy12ab" }),
    status: "active",
    assignedById: 3,
    assignedAt: new Date("2026-10-05T08:00:00Z"),
    archivedAt: null,
    ...changes,
  })

test("active ou archivée", () => {
  expect(build().isActive).toBe(true)
  expect(build({ status: "archived" }).isActive).toBe(false)
  expect(Assignment.STATUSES).toEqual(["active", "archived"])
})

test("porte son échéance et son envoi, nuls par défaut", () => {
  expect(build()).toMatchObject({ dueOn: null, batchPublicId: null })
  expect(build({ dueOn: "2026-10-08" }).dueOn).toBe("2026-10-08")
  expect(build({ batchPublicId: "Ab3dEf5hJk7mNp" }).batchPublicId).toBe("Ab3dEf5hJk7mNp")
})
