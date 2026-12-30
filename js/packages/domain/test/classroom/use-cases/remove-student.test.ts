import { beforeEach, expect, it } from "vitest"
import type { Classroom } from "../../../src/classroom/entities/classroom.ts"
import { ManageClassroomMembersPolicy } from "../../../src/classroom/policies/manage-classroom-members-policy.ts"
import type { ClassroomRepositoryPort } from "../../../src/classroom/ports/classroom-repository-port.ts"
import type { MembershipRepositoryPort } from "../../../src/classroom/ports/membership-repository-port.ts"
import { RemoveStudent } from "../../../src/classroom/use-cases/remove-student.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { UserRepositoryPort } from "../../../src/identity/ports/user-repository-port.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import type { TransactionPort } from "../../../src/shared/transaction-port.ts"
import { actor, classroom, codeOf, refused, stub, unwrap, user } from "../fakes.ts"

const NOW = new Date("2026-10-07T09:00:00Z")
const MONTH_AGO = new Date("2026-09-07T09:00:00Z")
const TEACHER = actor({ userId: 5, role: "teacher", schoolId: 31 })
const HEAD = actor({ userId: 60, role: "school_admin", schoolId: 31 })
const OTHER_HEAD = actor({ userId: 61, role: "school_admin", schoolId: 32 })
const KOFFI = user({ id: 41, publicId: "usr-koffi", firstName: "Koffi", lastName: "Yao", role: "student" })
const USERS = [
  KOFFI,
  user({ id: 42, publicId: "usr-awa", firstName: "Awa", lastName: "Bamba", role: "student" }),
  user({ id: 43, publicId: "usr-ailleurs", firstName: "Zoé", lastName: "Ailleurs", role: "student" }),
  user({ id: 44, publicId: "usr-prof", firstName: "Jean", lastName: "Kouadio", role: "teacher" }),
]

type Row = { leftAt: Date | null; removedAt?: Date; removedById?: number }
let journal: unknown[]
let rows: Map<string, Row>
let third: Classroom
beforeEach(() => {
  journal = []
  rows = new Map([
    ["7:41", { leftAt: null }],
    ["7:42", { leftAt: null }],
    ["8:43", { leftAt: null }],
  ])
  third = classroom({ publicId: "cls-3e2", name: "3e 2", schoolId: 31, levelId: 2, teacherIds: [5], activeStudentsCount: 2 })
})

const MEMBERSHIPS = stub<MembershipRepositoryPort>({
  async remove({ classroomId, studentId, removedById, at }) {
    journal.push(["remove", classroomId, studentId, removedById, at])
    const row = rows.get(`${classroomId}:${studentId}`)
    if (!row || row.leftAt !== null) return false
    rows.set(`${classroomId}:${studentId}`, { leftAt: at, removedAt: at, removedById })
    return true
  },
  isRemovedFrom: async ({ classroomId, studentId }) => rows.get(`${classroomId}:${studentId}`)?.removedAt !== undefined,
})
const remove = (studentPublicId: string, options: { actor?: Actor | null; classroomPublicId?: string } = {}) =>
  new RemoveStudent({
    classrooms: stub<ClassroomRepositoryPort>({
      async lockByPublicId({ publicId }) {
        journal.push(["lock", publicId])
        return publicId === third.publicId ? third : null
      },
    }),
    memberships: MEMBERSHIPS,
    users: stub<UserRepositoryPort>({ findByPublicId: async ({ publicId }) => USERS.find((row) => row.publicId === publicId) ?? null }),
    policy: new ManageClassroomMembersPolicy(),
    transaction: stub<TransactionPort>({
      async call(block) {
        journal.push("begin")
        const value = await block()
        journal.push("commit")
        return value
      },
    }),
    clock: fixedClock(NOW),
  }).call({ actor: TEACHER, classroomPublicId: "cls-3e2", studentPublicId, ...options })
const expectNothingRemoved = () => expect([...rows.values()]).toEqual([{ leftAt: null }, { leftAt: null }, { leftAt: null }])

it("IL-14 : l'enseignant de la classe retire Koffi, sous le verrou de la classe ; Awa reste", async () => {
  expect(unwrap(await remove("usr-koffi"))).toEqual({ classroom: third, student: KOFFI, removed: true })
  expect(journal).toEqual(["begin", ["lock", "cls-3e2"], ["remove", 7, 41, 5, NOW], "commit"])
  expect(rows.get("7:41")).toEqual({ leftAt: NOW, removedAt: NOW, removedById: 5 })
  expect(rows.get("7:42")).toEqual({ leftAt: null })
})

it("IL-12 : la direction de l'établissement et l'équipe retirent aussi, chacune retenue comme auteur", async () => {
  unwrap(await remove("usr-koffi", { actor: HEAD }))
  unwrap(await remove("usr-awa", { actor: actor({ userId: 70, role: "team" }) }))
  expect([rows.get("7:41")?.removedById, rows.get("7:42")?.removedById]).toEqual([60, 70])
})

it("IL-21 : un second retrait du même élève réussit sans rien écrire ; un seul départ, celui du premier", async () => {
  expect(unwrap(await remove("usr-koffi")).removed).toBe(true)
  expect(unwrap(await remove("usr-koffi", { actor: HEAD }))).toEqual({ classroom: third, student: KOFFI, removed: false })
  expect(rows.get("7:41")).toEqual({ leftAt: NOW, removedAt: NOW, removedById: 5 })
})

it("IL-12 : un enseignant d'une autre classe, une direction d'un autre établissement : not_found, rien n'est écrit", async () => {
  expect(codeOf(await remove("usr-koffi", { actor: actor({ userId: 6, role: "teacher", schoolId: 31 }) }))).toBe("not_found")
  expect(codeOf(await remove("usr-koffi", { actor: OTHER_HEAD }))).toBe("not_found")
  expectNothingRemoved()
})

it("IL-12 : un élève, même de la classe, et un visiteur : forbidden, rien n'est écrit", async () => {
  expect(codeOf(await remove("usr-koffi", { actor: actor({ userId: 42, role: "student" }) }))).toBe("forbidden")
  expect(codeOf(await remove("usr-koffi", { actor: null }))).toBe("forbidden")
  expectNothingRemoved()
})

it("une classe archivée : forbidden, raison classroom_archived ; rien n'est écrit", async () => {
  third = classroom({ publicId: "cls-3e2", schoolId: 31, teacherIds: [5], status: "archived" })
  expect(await remove("usr-koffi")).toEqual(refused("forbidden", { base: ["classroom_archived"] }))
  expect(journal).toEqual(["begin", ["lock", "cls-3e2"], "commit"])
  expect(codeOf(await remove("usr-koffi", { actor: OTHER_HEAD }))).toBe("not_found")
  expectNothingRemoved()
})

it("une classe inconnue : not_found, avant toute policy", async () => {
  expect(codeOf(await remove("usr-koffi", { classroomPublicId: "cls-inconnue" }))).toBe("not_found")
  expect(codeOf(await remove("usr-koffi", { actor: null, classroomPublicId: "cls-inconnue" }))).toBe("not_found")
  expectNothingRemoved()
})

it("un compte inconnu ou qui n'est pas un élève : not_found, rien n'est écrit", async () => {
  expect(codeOf(await remove("usr-inconnu"))).toBe("not_found")
  expect(codeOf(await remove("usr-prof"))).toBe("not_found")
  expectNothingRemoved()
})

it("un élève qui n'est pas dans la classe, ou l'a quittée sans en être retiré : not_found, son nom ne sort pas", async () => {
  rows.set("7:42", { leftAt: MONTH_AGO })
  expect(await remove("usr-ailleurs")).toEqual(refused("not_found"))
  expect(await remove("usr-awa")).toEqual(refused("not_found"))
  expect(rows.get("8:43")).toEqual({ leftAt: null })
  expect(rows.get("7:42")).toEqual({ leftAt: MONTH_AGO })
})
