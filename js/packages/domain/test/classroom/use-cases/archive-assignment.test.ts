import { beforeEach, expect, it } from "vitest"
import { Assignable } from "../../../src/classroom/entities/assignable.ts"
import { Assignment, type AssignmentFields } from "../../../src/classroom/entities/assignment.ts"
import { AssignPolicy } from "../../../src/classroom/policies/assign-policy.ts"
import type { AssignmentRepositoryPort } from "../../../src/classroom/ports/assignment-repository-port.ts"
import { ArchiveAssignment } from "../../../src/classroom/use-cases/archive-assignment.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, classroom, classroomsOf, codeOf, refused, stub, unwrap } from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")
const HOUR_AGO = new Date("2026-09-25T11:00:00Z")
const SIXTH = classroom({ schoolId: 1, id: 3, publicId: "cls6e1", name: "6ème 1", teacherIds: [7] })
const CLASSROOMS = classroomsOf(
  SIXTH,
  classroom({ schoolId: 1, id: 5, publicId: "cls6e3", name: "6ème 3", teacherIds: [7] }),
  classroom({ schoolId: 1, id: 4, publicId: "clsold", teacherIds: [7], status: "archived" }),
)
const MEIOSE = new Assignable({ type: "Exercise", id: 30, key: "ex-meiose", name: "Méiose" })
const assignment = (id: number, publicId: string, classroomId: number, fields: Partial<AssignmentFields> = {}) =>
  new Assignment({
    id,
    publicId,
    classroomId,
    assignable: MEIOSE,
    status: "active",
    assignedById: 7,
    assignedAt: new Date("2026-09-25T10:00:00Z"),
    archivedAt: null,
    ...fields,
  })
const STORED = [
  assignment(1, "asgactive", 3),
  assignment(2, "asgarchived", 3, { status: "archived", archivedAt: HOUR_AGO }),
  assignment(3, "asgold", 4),
]
const TEACHER = actor({ userId: 7, role: "teacher", schoolId: 1 })

let archived: unknown[]
beforeEach(() => {
  archived = []
})

const archive = (publicId: string, input: { classroomPublicId?: string; actor?: Actor | null } = {}) =>
  new ArchiveAssignment({
    classrooms: CLASSROOMS,
    assignments: stub<AssignmentRepositoryPort>({
      findByPublicId: async (key) => STORED.find((row) => row.publicId === key.publicId) ?? null,
      async archive(row) {
        archived.push(row)
      },
    }),
    policy: new AssignPolicy(),
    clock: fixedClock(NOW),
  }).call({ actor: TEACHER, classroomPublicId: "cls6e1", publicId, ...input })

it("archive l'assignation active, par l'utilisateur connecté, et la rend archivée avec sa classe", async () => {
  const value = unwrap(await archive("asgactive"))
  expect(archived).toEqual([{ id: 1, archivedById: 7, at: NOW }])
  expect(value.assignment).toEqual(assignment(1, "asgactive", 3, { status: "archived", archivedAt: NOW }))
  expect(value.classroom).toBe(SIXTH)
})

it("l'équipe peut retirer", async () => {
  unwrap(await archive("asgactive", { actor: actor({ userId: 99, role: "team", teamRole: "content" }) }))
  expect(archived).toEqual([{ id: 1, archivedById: 99, at: NOW }])
})

it("déjà archivée : conflict (already_archived), rien n'est écrit", async () => {
  expect(await archive("asgarchived")).toEqual(refused("conflict", { base: ["already_archived"] }))
  expect(archived).toEqual([])
})

it("une assignation inconnue, ou d'une autre classe que celle annoncée, est introuvable", async () => {
  expect(codeOf(await archive("inconnue"))).toBe("not_found")
  expect(codeOf(await archive("asgactive", { classroomPublicId: "cls6e3" }))).toBe("not_found")
  expect(codeOf(await archive("asgactive", { classroomPublicId: "inconnue" }))).toBe("not_found")
  expect(archived).toEqual([])
})

it("une classe qu'on n'enseigne pas, ou archivée : forbidden, rien n'est écrit", async () => {
  expect(codeOf(await archive("asgactive", { actor: actor({ userId: 8, role: "teacher", schoolId: 1 }) }))).toBe("forbidden")
  expect(codeOf(await archive("asgactive", { actor: null }))).toBe("forbidden")
  expect(await archive("asgold", { classroomPublicId: "clsold" })).toEqual(refused("forbidden", { base: ["classroom_archived"] }))
  expect(archived).toEqual([])
})
