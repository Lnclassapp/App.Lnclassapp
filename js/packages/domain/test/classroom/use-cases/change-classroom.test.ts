import { beforeEach, expect, it } from "vitest"
import { type StudentRegistrationFields, StudentRegistrationInput } from "../../../src/classroom/dtos/student-registration-input.ts"
import type { Classroom } from "../../../src/classroom/entities/classroom.ts"
import { Membership } from "../../../src/classroom/entities/membership.ts"
import { JoinPolicy } from "../../../src/classroom/policies/join-policy.ts"
import type { ClassroomRepositoryPort } from "../../../src/classroom/ports/classroom-repository-port.ts"
import type { MembershipRepositoryPort } from "../../../src/classroom/ports/membership-repository-port.ts"
import { ChangeClassroom } from "../../../src/classroom/use-cases/change-classroom.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { AuditLogPort } from "../../../src/identity/ports/audit-log-port.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { actor, classroom, JournalTransaction, referential, refused, school, schoolsOf, stub, taxonomyOf, unwrap } from "../fakes.ts"

const NOW = new Date("2026-10-08T12:00:00Z")
const TOKEN = "0a1b2c3d4e5f"
const STUDENT = actor({ userId: 41, role: "student" })
const open = (fields = {}) => classroom({ linkToken: TOKEN, activeStudentsCount: 12, ...fields })
const membership = (classroomStatus = "active", classroomId = 5) =>
  new Membership({ classroomId, studentId: 41, primary: true, joinedAt: new Date("2026-09-08T12:00:00Z"), leftAt: null, classroomStatus })
const choice = (fields: StudentRegistrationFields = {}) =>
  new StudentRegistrationInput({
    drenaPublicId: "drn-1",
    schoolPublicId: "sch-3",
    levelSlug: "2nde",
    classroomPublicId: "cls-7",
    ...fields,
  })
const link = (linkToken = TOKEN) => new StudentRegistrationInput({ linkToken })

let journal: unknown[][]
let transaction: JournalTransaction
beforeEach(() => {
  journal = []
  transaction = new JournalTransaction(journal)
})

type Options = {
  actor?: Actor | null
  dto?: StudentRegistrationInput
  classrooms?: readonly Classroom[]
  primary?: Membership | null
  removedFrom?: readonly number[]
  refuse?: boolean
  leaves?: boolean
  ip?: string | null
}
const change = (options: Options = {}) => {
  const { classrooms = [open()], primary = membership(), removedFrom = [], refuse = false, leaves = true } = options
  return new ChangeClassroom({
    classrooms: stub<ClassroomRepositoryPort>({
      async lockByPublicId({ publicId }) {
        journal.push(["lock", publicId])
        return classrooms.find((row) => row.publicId === publicId) ?? null
      },
      async lockByLinkToken({ token }) {
        journal.push(["lock_link", token])
        return classrooms.find((row) => row.linkToken === token) ?? null
      },
    }),
    schools: schoolsOf(school({ id: 3, publicId: "sch-3" })),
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
        return leaves
      },
      async addPrimary({ classroomId, studentId, via, at }) {
        journal.push(["add", classroomId, studentId, via, at])
        return refuse ? failure("conflict", { base: ["already_enrolled"] }) : success()
      },
    }),
    auditLog: stub<AuditLogPort>({
      async record(entry) {
        journal.push(["audit", entry])
        return true
      },
    }),
    policy: new JoinPolicy(),
    transaction,
    clock: fixedClock(NOW),
  }).call({ actor: options.actor === undefined ? STUDENT : options.actor, dto: options.dto ?? choice(), ip: options.ip ?? null })
}
const written = () => journal.filter(([step]) => ["leave", "add", "audit"].includes(String(step)))
const moved = (via = "standard", ip: string | null = null) => [
  "audit",
  {
    action: "classroom.student_moved",
    actorId: 41,
    at: NOW,
    ip,
    subjectType: "User",
    subjectId: 41,
    metadata: { from_classroom_id: 5, to_classroom_id: 7, to_school_id: 3, via },
  },
]

it("un élève dont la classe est active la quitte pour la classe choisie, voie « standard », et le changement est tracé", async () => {
  expect(unwrap(await change()).publicId).toBe("cls-7")
  expect(journal).toEqual([
    ["lock", "cls-7"],
    ["primary_for", 41],
    ["removed_from", 7, 41],
    ["leave", 41, NOW],
    ["add", 7, 41, "standard", NOW],
    moved(),
  ])
  expect(transaction.calls).toBe(1)
})

it("par un lien, la classe du lien, voie « link », même celle dont l'élève a été retiré (ADR-0085 §4.3)", async () => {
  unwrap(await change({ dto: link(), removedFrom: [7] }))
  expect(journal).toEqual([["lock_link", TOKEN], ["primary_for", 41], ["leave", 41, NOW], ["add", 7, 41, "link", NOW], moved("link")])
})

it("la classe dont l'élève a été retiré est refusée par la cascade, rien n'est écrit", async () => {
  expect(await change({ removedFrom: [7] })).toEqual(refused("forbidden", { base: ["removed_from_classroom"] }))
  expect(written()).toEqual([])
})

it.each([null, membership("archived")])("un élève sans classe active passe par « Choisis ta classe » : forbidden (%#)", async (primary) => {
  expect(await change({ primary })).toEqual(refused("forbidden", { base: ["no_active_classroom"] }))
  expect(written()).toEqual([])
})

it.each([choice(), link()])("la classe actuelle est refusée, par la cascade comme par son lien : invalid (%#)", async (dto) => {
  expect(await change({ dto, primary: membership("active", 7) })).toEqual(refused("invalid", { base: ["same_classroom"] }))
  expect(written()).toEqual([])
})

it.each([choice(), link()])("une classe pleine est refusée par JoinPolicy, par les deux voies, l'élève reste (%#)", async (dto) => {
  const full = [open({ activeStudentsCount: 80 })]
  expect(await change({ dto, classrooms: full })).toEqual(refused("forbidden", { base: ["classroom_full"] }))
  expect(written()).toEqual([])
})

it("le lien d'une classe archivée est refusé avec sa raison, un lien mort donne not_found", async () => {
  const archived = await change({ dto: link(), classrooms: [open({ status: "archived" })] })
  expect(archived).toEqual(refused("forbidden", { base: ["classroom_archived"] }))
  expect(await change({ dto: link("cccccccccccc") })).toEqual(refused("not_found"))
  expect(written()).toEqual([])
})

it("une classe hors de la cascade, ou aucune, est refusée sous le champ de la classe", async () => {
  expect(await change({ dto: choice({ schoolPublicId: "sch-other" }) })).toEqual(
    refused("invalid", { classroom_public_id: ["unavailable"] }),
  )
  expect(await change({ dto: choice({ classroomPublicId: null }) })).toEqual(refused("invalid", { classroom_public_id: ["blank"] }))
  expect(written()).toEqual([])
})

it("un visiteur ou tout autre rôle est refusé avant toute lecture", async () => {
  const others = (["teacher", "school_admin", "team"] as const).map((role) => actor({ userId: 5, role }))
  for (const other of [null, ...others]) expect(await change({ actor: other })).toEqual(refused("forbidden"))
  expect(journal).toEqual([])
  expect(transaction.calls).toBe(0)
})

it("atomicité : si la nouvelle adhésion échoue, l'ancienne n'est pas quittée, rien n'est tracé, un conflit neutre", async () => {
  expect(await change({ refuse: true })).toEqual(refused("conflict", { base: ["change_conflict"] }))
  expect(written()).toEqual([])
})

it("ADR-0050 : le changement est tracé avec l'adresse de la requête", async () => {
  unwrap(await change({ ip: "203.0.113.9" }))
  expect(journal.at(-1)).toEqual(moved("standard", "203.0.113.9"))
})

it("plus rien à quitter (close entre-temps) : forbidden no_active_classroom, rien n'est écrit", async () => {
  expect(await change({ leaves: false })).toEqual(refused("forbidden", { base: ["no_active_classroom"] }))
  expect(written()).toEqual([])
})

it("une classe archivée choisie par la cascade est refusée sous le champ de la classe", async () => {
  expect(await change({ classrooms: [open({ status: "archived" })] })).toEqual(refused("invalid", { classroom_public_id: ["unavailable"] }))
  expect(written()).toEqual([])
})

it.each([choice(), link()])("la classe actuelle, même pleine, donne same_classroom avant toute raison de JoinPolicy (%#)", async (dto) => {
  const full = [open({ activeStudentsCount: 80 })]
  const result = await change({ dto, primary: membership("active", 7), classrooms: full })
  expect(result).toEqual(refused("invalid", { base: ["same_classroom"] }))
})
