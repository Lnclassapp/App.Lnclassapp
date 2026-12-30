import { beforeEach, expect, it } from "vitest"
import { DeclareTeachingPolicy } from "../../../src/classroom/policies/declare-teaching-policy.ts"
import type { TeachingRepositoryPort } from "../../../src/classroom/ports/teaching-repository-port.ts"
import { DeclareTeaching } from "../../../src/classroom/use-cases/declare-teaching.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, classroom, classroomsOf, codeOf, refused, stub, unwrap } from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")
const SIXTH = classroom({ id: 11, publicId: "cls-6e1", schoolId: 31, name: "6ème 1" })
const CLASSROOMS = classroomsOf(
  SIXTH,
  classroom({ id: 12, publicId: "cls-autre", schoolId: 32 }),
  classroom({ id: 13, publicId: "cls-arch", schoolId: 31, status: "archived" }),
)
const TEACHER = actor({ userId: 5, role: "teacher", schoolId: 31 })

let declared: [number, number, Date][]
beforeEach(() => {
  declared = []
})
const declare = (classroomPublicId: string, by: Actor | null = TEACHER) =>
  new DeclareTeaching({
    classrooms: CLASSROOMS,
    teachings: stub<TeachingRepositoryPort>({
      async declare({ teacherId, classroomId, at }) {
        if (declared.some(([teacher, room]) => teacher === teacherId && room === classroomId)) return "already"
        declared.push([teacherId, classroomId, at])
        return "created"
      },
    }),
    policy: new DeclareTeachingPolicy(),
    clock: fixedClock(NOW),
  }).call({ actor: by, classroomPublicId })

it("déclare l'enseignant dans une classe active de son école, à l'heure de l'horloge", async () => {
  expect(unwrap(await declare("cls-6e1"))).toBe(SIXTH)
  expect(declared).toEqual([[5, 11, NOW]])
})

it("déclarer deux fois la même classe réussit sans doublon", async () => {
  await declare("cls-6e1")
  unwrap(await declare("cls-6e1"))
  expect(declared).toEqual([[5, 11, NOW]])
})

it("une classe d'une autre école, ou archivée : refus, rien n'est écrit", async () => {
  expect(await declare("cls-autre")).toEqual(refused("forbidden", { base: ["other_school"] }))
  expect(await declare("cls-arch")).toEqual(refused("forbidden", { base: ["classroom_archived"] }))
  expect(declared).toEqual([])
})

it("hors du rôle enseignant : refus", async () => {
  expect(codeOf(await declare("cls-6e1", actor({ userId: 7, role: "team" })))).toBe("forbidden")
  expect(codeOf(await declare("cls-6e1", null))).toBe("forbidden")
  expect(declared).toEqual([])
})

it("une classe inconnue : not_found", async () => {
  expect(codeOf(await declare("cls-inconnue"))).toBe("not_found")
  expect(declared).toEqual([])
})
