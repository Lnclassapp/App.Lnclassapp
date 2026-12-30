import { beforeEach, expect, it } from "vitest"
import { type StudentRegistrationFields, StudentRegistrationInput } from "../../../src/classroom/dtos/student-registration-input.ts"
import type { Classroom, ClassroomFields } from "../../../src/classroom/entities/classroom.ts"
import { Membership } from "../../../src/classroom/entities/membership.ts"
import { JoinPolicy } from "../../../src/classroom/policies/join-policy.ts"
import type { ClassroomRepositoryPort } from "../../../src/classroom/ports/classroom-repository-port.ts"
import type { MembershipRepositoryPort } from "../../../src/classroom/ports/membership-repository-port.ts"
import { JoinAsStudent } from "../../../src/classroom/use-cases/join-as-student.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { School } from "../../../src/school/entities/school.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import {
  actor,
  classroom,
  codeOf,
  FakeEventLog,
  JournalTransaction,
  referential,
  refused,
  school,
  schoolsOf,
  stub,
  taxonomyOf,
  unwrap,
} from "../fakes.ts"

const NOW = new Date("2026-10-08T12:00:00Z")
const TOKEN = "0a1b2c3d4e5f"
const CODE = "k7m4q2"
const STUDENT = actor({ userId: 41, role: "student" })
const SCHOOL = school({ id: 3, publicId: "sch-3" })
const open = (fields: ClassroomFields = {}) =>
  classroom({ name: "3e 2", levelId: 4, linkToken: TOKEN, joinCode: CODE, activeStudentsCount: 12, ...fields })
const membership = (classroomStatus: string) =>
  new Membership({
    classroomId: 5,
    studentId: 41,
    primary: true,
    joinedAt: new Date("2025-09-03T12:00:00Z"),
    leftAt: null,
    classroomStatus,
  })
const choice = (fields: StudentRegistrationFields = {}) =>
  new StudentRegistrationInput({
    drenaPublicId: "drn-1",
    schoolPublicId: "sch-3",
    levelSlug: "3eme",
    classroomPublicId: "cls-7",
    ...fields,
  })
const coded = (joinCode: string) => new StudentRegistrationInput({ joinCode })

let journal: unknown[][]
let transaction: JournalTransaction
let eventLog: FakeEventLog
beforeEach(() => {
  journal = []
  transaction = new JournalTransaction(journal)
  eventLog = new FakeEventLog()
})

type Options = {
  actor?: Actor | null
  dto?: StudentRegistrationInput
  classrooms?: readonly Classroom[]
  schools?: readonly School[]
  primary?: Membership | null
  removedFrom?: readonly number[]
  refuse?: boolean
}
function join(options: Options = {}) {
  const { classrooms = [open()], schools = [SCHOOL], primary = null, removedFrom = [], refuse = false } = options
  const seen = (step: string, key: string, isIt: (row: Classroom) => boolean) => {
    journal.push([step, key])
    return classrooms.find(isIt) ?? null
  }
  return new JoinAsStudent({
    classrooms: stub<ClassroomRepositoryPort>({
      lockByPublicId: async ({ publicId }) => seen("lock", publicId, (row) => row.publicId === publicId),
      lockByLinkToken: async ({ token }) => seen("lock_link", token, (row) => row.linkToken === token),
      findByJoinCode: async ({ code }) => seen("find_code", code, (row) => row.joinCode === code),
    }),
    schools: schoolsOf(...schools),
    taxonomy: taxonomyOf(referential().lookup),
    memberships: stub<MembershipRepositoryPort>({
      async primaryFor({ studentId }) {
        journal.push(["primary_for", studentId])
        return primary
      },
      async isRemovedFrom({ classroomId, studentId }) {
        journal.push(["removed_from", classroomId, studentId])
        return removedFrom.includes(classroomId)
      },
      async leavePrimary({ studentId, at }) {
        journal.push(["leave", studentId, at])
        return true
      },
      async addPrimary({ classroomId, studentId, via, at }) {
        if (refuse) return failure("conflict", { base: ["already_member"] })
        journal.push(["add", classroomId, studentId, via, at])
        return success()
      },
    }),
    policy: new JoinPolicy(),
    transaction,
    clock: fixedClock(NOW),
    eventLog,
  }).call({ actor: options.actor === undefined ? STUDENT : options.actor, dto: options.dto ?? choice() })
}
const added = () => journal.find(([step]) => step === "add")

it("IL-17 : un élève dont la classe principale est archivée la quitte et entre dans la classe choisie, voie « standard »", async () => {
  expect(unwrap(await join({ primary: membership("archived") })).publicId).toBe("cls-7")
  expect(journal).toEqual([
    ["primary_for", 41],
    ["lock", "cls-7"],
    ["removed_from", 7, 41],
    ["leave", 41, NOW],
    ["add", 7, 41, "standard", NOW],
  ])
  expect(transaction.calls).toBe(1)
})

it("IL-15 : un élève retiré (sans classe principale) entre dans une autre classe, sans rien quitter", async () => {
  unwrap(await join({ removedFrom: [5] }))
  expect(journal).toEqual([
    ["primary_for", 41],
    ["lock", "cls-7"],
    ["removed_from", 7, 41],
    ["add", 7, 41, "standard", NOW],
  ])
})

it.each([choice(), coded(CODE)])(
  "IL-15 : la classe dont l'élève a été retiré est refusée par la cascade et par le code (%#)",
  async (dto) => {
    expect(await join({ dto, removedFrom: [7] })).toEqual(refused("forbidden", { base: ["removed_from_classroom"] }))
    expect(added()).toBeUndefined()
  },
)

it("IL-16 : par son lien, la classe dont l'élève a été retiré le reprend, voie « link »", async () => {
  unwrap(await join({ dto: choice({ linkToken: TOKEN, classroomPublicId: null }), removedFrom: [7] }))
  expect(journal).toEqual([
    ["primary_for", 41],
    ["lock_link", TOKEN],
    ["add", 7, 41, "link", NOW],
  ])
})

it("IL-16 : un lien valide l'emporte sur la classe envoyée, et n'a besoin ni d'établissement ni de niveau", async () => {
  const other = open({ id: 8, publicId: "cls-8", linkToken: "ffffffffffff" })
  const dto = new StudentRegistrationInput({ linkToken: TOKEN, classroomPublicId: "cls-8" })
  expect(unwrap(await join({ dto, classrooms: [open(), other], primary: membership("archived") })).publicId).toBe("cls-7")
  expect(added()).toEqual(["add", 7, 41, "link", NOW])
})

it.each([
  { cas: "inconnu", schools: [SCHOOL], token: "cccccccccccc" },
  { cas: "établissement inactif", schools: [school({ id: 3, publicId: "sch-3", status: "inactive" })], token: TOKEN },
])("un lien qui ne mène plus à une classe ouverte : not_found, rien n'est écrit ($cas)", async ({ schools, token }) => {
  expect(codeOf(await join({ dto: choice({ linkToken: token }), schools }))).toBe("not_found")
  expect(journal).toEqual([
    ["primary_for", 41],
    ["lock_link", token],
    ["lock_link", token],
  ])
})

it("ADR-0088 : le lien d'une classe archivée est refusé avec sa raison, rien n'est écrit", async () => {
  const result = await join({ dto: choice({ linkToken: TOKEN }), classrooms: [open({ status: "archived" })] })
  expect(result).toEqual(refused("forbidden", { base: ["classroom_archived"] }))
  expect(added()).toBeUndefined()
})

it.each([
  { cas: "archivée", candidate: open({ status: "archived" }), fields: {} },
  { cas: "d'une autre année", candidate: open({ schoolYear: "2025-2026" }), fields: {} },
  { cas: "d'un autre niveau", candidate: open({ levelId: 99 }), fields: {} },
  { cas: "d'un autre établissement", candidate: open(), fields: { schoolPublicId: "sch-other" } },
  { cas: "d'un niveau non envoyé", candidate: open(), fields: { levelSlug: "6eme" } },
  { cas: "d'un établissement en brouillon", candidate: open({ schoolId: 5 }), fields: { schoolPublicId: "sch-5" } },
  { cas: "inconnue", candidate: open({ publicId: "cls-other" }), fields: {} },
])("une classe hors de la cascade est refusée en invalid sous la classe, rien n'est écrit ($cas)", async ({ candidate, fields }) => {
  const schools = [SCHOOL, school({ id: 5, publicId: "sch-5", status: "draft" })]
  const result = await join({ dto: choice(fields), classrooms: [candidate], schools })
  expect(result).toEqual(refused("invalid", { classroom_public_id: ["unavailable"] }))
  expect(journal).toEqual([
    ["primary_for", 41],
    ["lock", "cls-7"],
  ])
})

it("aucune classe choisie : invalid, la classe est demandée", async () => {
  expect(await join({ dto: choice({ classroomPublicId: null }) })).toEqual(refused("invalid", { classroom_public_id: ["blank"] }))
  expect(journal).toEqual([["primary_for", 41]])
})

it.each([choice(), choice({ linkToken: TOKEN }), choice({ classroomPublicId: null }), coded(CODE)])(
  "IL-18 : un élève dont la classe principale est active l'apprend avant tout, même un code, et rien ne change (%#)",
  async (dto) => {
    expect(await join({ dto, primary: membership("active") })).toEqual(refused("forbidden", { base: ["already_enrolled"] }))
    expect(journal).toEqual([["primary_for", 41]])
  },
)

it.each([choice(), choice({ linkToken: TOKEN })])("une classe pleine est refusée par les deux voies, avec sa raison (%#)", async (dto) => {
  const full = [open({ activeStudentsCount: 80 })]
  expect(await join({ dto, classrooms: full })).toEqual(refused("forbidden", { base: ["classroom_full"] }))
  expect(added()).toBeUndefined()
})

it("un visiteur n'a pas de compte à inscrire, tout autre rôle est refusé ; rien n'est lu", async () => {
  const others = (["teacher", "school_admin", "team"] as const).map((role) => actor({ userId: 5, role }))
  for (const other of [null, ...others]) expect(await join({ actor: other })).toEqual(refused("forbidden"))
  expect(journal).toEqual([])
  expect(transaction.calls).toBe(0)
})

it("atomicité : si la nouvelle adhésion échoue, l'archivée n'est pas quittée", async () => {
  expect(await join({ primary: membership("archived"), refuse: true })).toEqual(refused("conflict", { base: ["already_member"] }))
  expect(journal).toEqual([])
})

it("CA-D7 : un élève sans classe entre dans la classe du code qu'il tape, voie « code »", async () => {
  expect(unwrap(await join({ dto: coded("K7M 4Q2"), primary: membership("archived") })).publicId).toBe("cls-7")
  expect(journal).toEqual([
    ["primary_for", 41],
    ["find_code", CODE],
    ["lock", "cls-7"],
    ["removed_from", 7, 41],
    ["leave", 41, NOW],
    ["add", 7, 41, "code", NOW],
  ])
})

it("CA-B3 : un code inconnu, mal formé ou d'une classe archivée est refusé de même sous le code, rien n'est écrit", async () => {
  const unknown = refused("invalid", { join_code: ["unknown"] })
  for (const code of ["zzzzzz", "kfm37"]) expect(await join({ dto: coded(code) })).toEqual(unknown)
  expect(await join({ dto: coded(CODE), classrooms: [open({ status: "archived" })] })).toEqual(unknown)
  expect(added()).toBeUndefined()
})

it("entrer dans une classe écrit classroom_joined avec sa voie d'entrée", async () => {
  unwrap(await join())
  expect(eventLog.events).toMatchObject([
    {
      name: "classroom_joined",
      dedupKey: "join:41:7",
      userId: 41,
      role: "student",
      schoolId: 3,
      classroomId: 7,
      properties: { source: "standard" },
    },
  ])
})

it("un journal qui échoue ne fait jamais échouer l'entrée ; une entrée refusée n'écrit rien", async () => {
  eventLog.failNext = true
  unwrap(await join())
  expect(codeOf(await join({ refuse: true }))).toBe("conflict")
  expect(eventLog.events).toEqual([])
})
