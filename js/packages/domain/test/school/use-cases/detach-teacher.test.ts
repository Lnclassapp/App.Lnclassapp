import { expect, test } from "vitest"
import type { AssignmentRepositoryPort } from "../../../src/classroom/ports/assignment-repository-port.ts"
import type { TeachingRepositoryPort } from "../../../src/classroom/ports/teaching-repository-port.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { UserRepositoryPort } from "../../../src/identity/ports/user-repository-port.ts"
import { TeacherDeparture } from "../../../src/school/entities/teacher-departure.ts"
import { ManageSchoolTeachersPolicy } from "../../../src/school/policies/manage-school-teachers-policy.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import type { TeacherDepartureRepositoryPort } from "../../../src/school/ports/teacher-departure-repository-port.ts"
import { DetachTeacher } from "../../../src/school/use-cases/detach-teacher.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { success } from "../../../src/shared/result.ts"
import { daysBefore, direction, FakeAuditLog, FakeTransaction, school, stub, team, user } from "../fakes.ts"

const NOW = new Date("2026-10-01T09:00:00Z")
const EARLIER = new Date("2026-10-01T08:00:00Z")
const [A, B] = [31, 32]
const HEAD = direction()
const AWA = user({ id: 41, publicId: "awa" })
const USERS = [
  AWA,
  user({ id: 42, publicId: "yao", role: "student" }),
  user({ id: 43, publicId: "zadi" }),
  user({ id: 44, publicId: "anne", anonymizedAt: daysBefore(NOW, 1) }),
  user({ id: 45, publicId: "paul" }),
]
type Row = { id: number; by: number; schoolId: number; status: string; archivedById: number | null; archivedAt: Date | null }
const active = (id: number, by: number, schoolId: number): Row => ({
  id,
  by,
  schoolId,
  status: "active",
  archivedById: null,
  archivedAt: null,
})

function setup({ alsoInB = false } = {}) {
  /** [enseignant, établissement], du plus ancien au plus récent. */
  let attachments = [[41, A], [43, 33], ...(alsoInB ? [[41, B]] : [])]
  /** [enseignant, classe, établissement] */
  let declarations = [
    [41, 101, A],
    [41, 102, A],
    [41, 201, B],
    [46, 101, A],
  ]
  let assignments = [
    active(1, 41, A),
    active(2, 41, A),
    active(3, 41, A),
    { id: 4, by: 41, schoolId: A, status: "archived", archivedById: 46, archivedAt: EARLIER },
    active(5, 41, B),
    active(6, 46, A),
  ]
  const calls: string[] = []
  const departures: TeacherDeparture[] = []
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const useCase = new DetachTeacher({
    schools: stub<SchoolRepositoryPort>({
      findById: async ({ id }) => ([A, B, 33].includes(id) ? school({ id, status: id === 33 ? "inactive" : "active" }) : null),
      async lockTeacher() {
        calls.push("lockTeacher")
      },
      async detachTeacher({ teacherId, schoolId }) {
        calls.push("detachTeacher")
        const before = attachments.length
        attachments = attachments.filter(([teacher, attached]) => teacher !== teacherId || attached !== schoolId)
        return before - attachments.length
      },
      async promotePrimary({ teacherId }) {
        calls.push("promotePrimary")
        return attachments.find(([teacher]) => teacher === teacherId)?.[1] ?? null
      },
    }),
    users: stub<UserRepositoryPort>({ findByPublicId: async ({ publicId }) => USERS.find((row) => row.publicId === publicId) ?? null }),
    teachings: stub<TeachingRepositoryPort>({
      async withdrawAllInSchool({ teacherId, schoolId }) {
        const before = declarations.length
        declarations = declarations.filter(([teacher, , taught]) => teacher !== teacherId || taught !== schoolId)
        return before - declarations.length
      },
    }),
    assignments: stub<AssignmentRepositoryPort>({
      async archiveAllByTeacherInSchool({ teacherId, schoolId, archivedById, at }) {
        const targets = assignments.filter((row) => row.by === teacherId && row.schoolId === schoolId && row.status === "active")
        assignments = assignments.map((row) => (targets.includes(row) ? { ...row, status: "archived", archivedById, archivedAt: at } : row))
        return targets.length
      },
    }),
    departures: stub<TeacherDepartureRepositoryPort>({
      async record({ at, ...input }) {
        const id = departures.length + 1
        const departure = new TeacherDeparture({ id, ...input, detachedAt: at, reinstatedById: null, reinstatedAt: null })
        departures.push(departure)
        return departure
      },
    }),
    auditLog,
    policy: new ManageSchoolTeachersPolicy(),
    transaction,
    clock: fixedClock(NOW),
  })
  const detach = (teacherPublicId = "awa", actor: Actor = HEAD, schoolId: number | null = actor.schoolId) =>
    useCase.call({ actor, schoolId, teacherPublicId })
  const state = () => ({ attachments, declarations, assignments, departures: departures.length, audited: auditLog.events.length })
  return { detach, state, calls, departures, auditLog, transaction }
}

test("GD-14, GD-15 : rattachement et déclarations de A retirés, ses 3 devoirs actifs archivés, départ ouvert, journal", async () => {
  const { detach, state, departures, auditLog, transaction } = setup()
  expect(await detach()).toEqual(success({ teacher: AWA, classroomsCount: 2, assignmentsArchived: 3 }))
  expect(transaction.calls).toBe(1)
  const { attachments, declarations, assignments } = state()
  expect(attachments).toEqual([[43, 33]])
  expect(declarations).toEqual([
    [41, 201, B],
    [46, 101, A],
  ])
  // L'archivé le reste, tel quel ; le devoir d'une classe de B et celui d'un collègue restent actifs.
  expect(assignments.map(({ status, archivedById, archivedAt }) => [status, archivedById, archivedAt])).toEqual([
    ["archived", 7, NOW],
    ["archived", 7, NOW],
    ["archived", 7, NOW],
    ["archived", 46, EARLIER],
    ["active", null, null],
    ["active", null, null],
  ])
  expect(departures).toEqual([
    new TeacherDeparture({ id: 1, teacherId: 41, schoolId: A, detachedById: 7, detachedAt: NOW, reinstatedById: null, reinstatedAt: null }),
  ])
  expect(auditLog.events).toEqual([
    {
      action: "teacher.detached",
      actorId: 7,
      at: NOW,
      subjectType: "User",
      subjectId: 41,
      metadata: { school_id: A, classrooms_count: 2, assignments_archived: 3 },
    },
  ])
})

test("ME-20 : retiré de A, il garde B, devenu principal ; ses classes et devoirs de B restent", async () => {
  const { detach, state, calls } = setup({ alsoInB: true })
  expect((await detach()).ok).toBe(true)
  expect(state().attachments).toEqual([
    [43, 33],
    [41, B],
  ])
  // Sous le verrou du compte, le retrait puis la promotion du plus ancien restant.
  expect(calls).toEqual(["lockTeacher", "detachTeacher", "promotePrimary"])
  expect(state().declarations).toContainEqual([41, 201, B])
  expect(state().assignments[4]?.status).toBe("active")
})

test("GD-16 : la direction de A qui envoie l'établissement B : refus, rien n'est écrit", async () => {
  const { detach, state, transaction } = setup({ alsoInB: true })
  const before = state()
  expect(await detach("awa", HEAD, B)).toMatchObject({ code: "forbidden" })
  expect(state()).toEqual(before)
  expect(transaction.calls).toBe(0)
})

test.each<[string, string, Actor, number | null, string]>([
  ["GD-16 : un enseignant d'un autre établissement", "zadi", HEAD, A, "not_found"],
  ["GD-17 : la direction d'un établissement inactif", "zadi", direction({ userId: 8, schoolId: 33 }), 33, "forbidden"],
  ["GD-17 : l'équipe", "awa", team("admin", 9), A, "forbidden"],
  ["GD-17 : l'équipe, sans établissement", "awa", team("admin", 9), null, "forbidden"],
  ["GD-18 : un enseignant en attente, sans rattachement", "paul", HEAD, A, "not_found"],
  ["un compte inconnu", "nobody", HEAD, A, "not_found"],
  ["un compte non enseignant", "yao", HEAD, A, "not_found"],
  ["un compte anonymisé", "anne", HEAD, A, "not_found"],
])("%s : refusé, rien n'est écrit", async (_title, target, actor, schoolId, code) => {
  const { detach, state } = setup()
  const before = state()
  expect(await detach(target, actor, schoolId)).toMatchObject({ ok: false, code })
  expect(state()).toEqual(before)
})

test("déjà retiré (deux onglets) : le second retrait est introuvable", async () => {
  const { detach, state } = setup()
  expect((await detach()).ok).toBe(true)
  expect(await detach()).toMatchObject({ code: "not_found" })
  expect(state()).toMatchObject({ departures: 1, audited: 1 })
})
