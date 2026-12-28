import { beforeEach, expect, it } from "vitest"
import { WithdrawTeachingPolicy } from "../../../src/classroom/policies/withdraw-teaching-policy.ts"
import type { TeachingRepositoryPort } from "../../../src/classroom/ports/teaching-repository-port.ts"
import { WithdrawTeaching } from "../../../src/classroom/use-cases/withdraw-teaching.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { actor, classroom, classroomsOf, codeOf, stub, unwrap } from "../fakes.ts"

const SIXTH = classroom({ id: 11, publicId: "cls-6e1", schoolId: 31, name: "6ème 1", teacherIds: [5] })
const CLASSROOMS = classroomsOf(
  SIXTH,
  classroom({ id: 12, publicId: "cls-autre", schoolId: 32, teacherIds: [5] }),
  classroom({ id: 13, publicId: "cls-arch", schoolId: 31, teacherIds: [5], status: "archived" }),
)
const TEACHER = actor({ userId: 5, role: "teacher", schoolId: 31 })
const ALL = ["5:11", "5:12", "5:13", "6:11"]

/** Les déclarations « enseignant:classe ». */
let pairs: string[]
beforeEach(() => {
  pairs = [...ALL]
})
const withdraw = (classroomPublicId: string, by: Actor | null = TEACHER) =>
  new WithdrawTeaching({
    classrooms: CLASSROOMS,
    teachings: stub<TeachingRepositoryPort>({
      async withdraw({ teacherId, classroomId }) {
        pairs = pairs.filter((pair) => pair !== `${teacherId}:${classroomId}`)
      },
    }),
    policy: new WithdrawTeachingPolicy(),
  }).call({ actor: by, classroomPublicId })

it("retire l'enseignant de la classe, sans toucher aux autres enseignants ; une seconde fois ne change rien", async () => {
  expect(unwrap(await withdraw("cls-6e1"))).toBe(SIXTH)
  expect(pairs).toEqual(["5:12", "5:13", "6:11"])
  unwrap(await withdraw("cls-6e1"))
  expect(pairs).toEqual(["5:12", "5:13", "6:11"])
})

it("une classe archivée : l'enseignant s'en retire", async () => {
  unwrap(await withdraw("cls-arch"))
  expect(pairs).toEqual(["5:11", "5:12", "6:11"])
})

it("une autre école, un autre rôle, un visiteur : refus ; une classe inconnue : not_found ; les déclarations restent", async () => {
  expect(codeOf(await withdraw("cls-autre"))).toBe("forbidden")
  expect(codeOf(await withdraw("cls-6e1", actor({ userId: 5, role: "student" })))).toBe("forbidden")
  expect(codeOf(await withdraw("cls-6e1", null))).toBe("forbidden")
  expect(codeOf(await withdraw("cls-inconnue"))).toBe("not_found")
  expect(pairs).toEqual(ALL)
})
