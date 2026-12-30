import { beforeEach, expect, it } from "vitest"
import type { ClassroomFields } from "../../../src/classroom/entities/classroom.ts"
import { JoinCode } from "../../../src/classroom/entities/join-code.ts"
import { ManageClassroomMembersPolicy } from "../../../src/classroom/policies/manage-classroom-members-policy.ts"
import type { ClassroomRepositoryPort } from "../../../src/classroom/ports/classroom-repository-port.ts"
import { ChangeClassroomLink } from "../../../src/classroom/use-cases/change-classroom-link.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, classroom, codeOf, FakeAuditLog, FakeTransaction, refused, stub, unwrap } from "../fakes.ts"

const NOW = new Date("2026-10-24T09:00:00Z")
const TEACHER = actor({ userId: 1, role: "teacher", schoolId: 7 })
const TEAM = actor({ userId: 9, role: "team" })

let stored: ClassroomFields
/** Le verrou n'a de sens que dans la transaction : le nombre de transactions ouvertes est retenu. */
let locked: unknown[]
let rotated: number[]
let transaction: FakeTransaction
let auditLog: FakeAuditLog

beforeEach(() => {
  stored = { id: 11, publicId: "cls-3e2", schoolId: 7, name: "3e 2", linkToken: "a1b2c3d4e5f6", joinCode: "abcdef", teacherIds: [1, 2] }
  locked = []
  rotated = []
  transaction = new FakeTransaction()
  auditLog = new FakeAuditLog()
})

const change = (by: Actor | null, publicId = "cls-3e2") =>
  new ChangeClassroomLink({
    classrooms: stub<ClassroomRepositoryPort>({
      async lockByPublicId(input) {
        locked.push([input.publicId, transaction.calls])
        return input.publicId === stored.publicId ? classroom(stored) : null
      },
      async regenerateLinkAndCode({ id }) {
        const renewed = { linkToken: `0a0b0c00000${rotated.length + 1}`, joinCode: `k7m4q${rotated.length + 3}` }
        rotated.push(id)
        stored = { ...stored, ...renewed }
        return renewed
      },
    }),
    auditLog,
    policy: new ManageClassroomMembersPolicy(),
    transaction,
    clock: fixedClock(NOW),
  }).call({ actor: by, publicId })

it("IL-11 : l'enseignant change le lien ; la classe rendue porte le nouveau jeton, l'ancien est remplacé", async () => {
  const before = classroom(stored)
  const changed = unwrap(await change(TEACHER))
  expect(changed.linkToken).not.toBe("a1b2c3d4e5f6")
  expect(changed).toEqual(classroom(stored))
  expect([changed.publicId, changed.name, changed.schoolId, changed.teacherIds]).toEqual([before.publicId, "3e 2", 7, [1, 2]])
  expect(rotated).toEqual([11])
})

it("CA-B6 : le code change avec le lien, d'un seul geste", async () => {
  const { joinCode } = unwrap(await change(TEACHER))
  expect(joinCode).not.toBe("abcdef")
  expect(joinCode).toBe(stored.joinCode)
  expect(JoinCode.isValid(joinCode)).toBe(true)
})

it("CA-B6 : l'action est journalisée (qui, quelle classe, quand), sans le jeton ni le code", async () => {
  await change(TEACHER)
  expect(auditLog.events).toEqual([
    {
      action: "school.changed",
      actorId: 1,
      at: NOW,
      subjectType: "School",
      subjectId: 7,
      metadata: { change: "classroom_link_and_code_changed", classroom_public_id: "cls-3e2" },
    },
  ])
})

it("CA-B6 : un refus ne journalise rien", async () => {
  await change(actor({ userId: 3, role: "teacher" }))
  await change(actor({ userId: 40, role: "student" }))
  await change(TEAM, "inconnue")
  expect(auditLog.events).toEqual([])
})

it("IL-11 : la classe est lue sous verrou, dans la transaction", async () => {
  await change(TEACHER)
  expect(locked).toEqual([["cls-3e2", 1]])
  expect(transaction.calls).toBe(1)
})

it("IL-11 : un second enseignant de la classe change le même lien, celui de la classe", async () => {
  const first = unwrap(await change(TEACHER)).linkToken
  const second = unwrap(await change(actor({ userId: 2, role: "teacher", schoolId: 7 }))).linkToken
  expect(second).not.toBe(first)
  expect(second).toBe(stored.linkToken)
  expect(rotated).toEqual([11, 11])
})

it("IL-12 : la direction de l'établissement de la classe et l'équipe changent le lien", async () => {
  unwrap(await change(actor({ userId: 5, role: "school_admin", schoolId: 7 })))
  unwrap(await change(TEAM))
  expect(rotated).toEqual([11, 11])
})

it("IL-12 : un enseignant qui n'enseigne pas dans la classe reçoit not_found, le jeton ne change pas", async () => {
  expect(codeOf(await change(actor({ userId: 3, role: "teacher" })))).toBe("not_found")
  expect(stored.linkToken).toBe("a1b2c3d4e5f6")
  expect(rotated).toEqual([])
})

it("IL-12 : la direction d'un autre établissement reçoit not_found", async () => {
  expect(codeOf(await change(actor({ userId: 5, role: "school_admin", schoolId: 8 })))).toBe("not_found")
  expect(rotated).toEqual([])
})

it("IL-12 : un élève reçoit forbidden", async () => {
  expect(codeOf(await change(actor({ userId: 40, role: "student" })))).toBe("forbidden")
  expect(rotated).toEqual([])
})

it("une classe inconnue : not_found", async () => {
  expect(codeOf(await change(TEAM, "inconnue"))).toBe("not_found")
  expect(rotated).toEqual([])
})

it("une classe archivée garde son jeton : forbidden, raison classroom_archived", async () => {
  stored = { ...stored, status: "archived" }
  expect(await change(TEACHER)).toEqual(refused("forbidden", { base: ["classroom_archived"] }))
  expect(rotated).toEqual([])
})
